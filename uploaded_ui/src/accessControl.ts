import { signInWithEmailAndPassword, signOut } from 'firebase/auth';
import { auth, authPersistenceReady } from './firebase';
import { setAccountStorageScope } from './accountStorage';

export interface AccessSession {
  uid: string;
  username: string;
  role: 'admin' | 'user';
  loginAt: number;
}

interface SessionPayload { session?: AccessSession; error?: string }

function validSession(value: AccessSession | undefined): value is AccessSession {
  return !!value && typeof value.uid === 'string' && !!value.uid &&
    typeof value.username === 'string' && (value.role === 'admin' || value.role === 'user') &&
    Number.isFinite(value.loginAt);
}

async function readError(res: Response, fallback: string): Promise<string> {
  try { return ((await res.json()) as SessionPayload).error || fallback; } catch { return fallback; }
}

export async function loginWithPassword(usernameInput: string, password: string): Promise<{
  success: boolean; session?: AccessSession; error?: string;
}> {
  const username = usernameInput.trim();
  if (!username || !password) return { success: false, error: 'Enter your username and password.' };
  try {
    await authPersistenceReady;
    let email = username;
    if (!username.includes('@')) {
      const resolved = await fetch('/api/auth/firebase/resolve-login', {
        method: 'POST', credentials: 'same-origin', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ username, password }),
      });
      if (!resolved.ok) throw new Error(await readError(resolved, 'Invalid credentials.'));
      email = (await resolved.json()).email;
      if (typeof email !== 'string' || !email) throw new Error('Invalid login response.');
    }
    const { user } = await signInWithEmailAndPassword(auth, email, password);
    const idToken = await user.getIdToken(true);
    const response = await fetch('/api/auth/firebase/session', {
      method: 'POST', credentials: 'same-origin', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ idToken, ...(!username.includes('@') ? { username } : {}) }),
    });
    if (!response.ok) throw new Error(await readError(response, 'Session creation failed.'));
    const { session } = (await response.json()) as SessionPayload;
    if (!validSession(session) || session.uid !== user.uid || auth.currentUser?.uid !== session.uid) {
      throw new Error('Invalid account session.');
    }
    setAccountStorageScope(session.uid);
    return { success: true, session };
  } catch (error) {
    setAccountStorageScope(null);
    try { await logoutSession(); } catch (cleanupError) { console.error('Login cleanup failed', cleanupError); }
    return { success: false, error: error instanceof Error ? error.message : 'Sign-in failed.' };
  }
}

export async function fetchCurrentSession(): Promise<AccessSession | null> {
  await Promise.race([
    (async () => {
      await authPersistenceReady;
      await auth.authStateReady();
    })(),
    new Promise<void>((resolve) => setTimeout(resolve, 3000)),
  ]).catch(() => {});

  let response: Response;
  try {
    response = await fetch('/api/auth/firebase/session', {
      credentials: 'same-origin', headers: { Accept: 'application/json' },
      signal: AbortSignal.timeout(10000), cache: 'no-store',
    });
  } catch (error) {
    // Transient network failure (offline, timeout, DNS): never sign the user out.
    console.warn('Session validation failed (network)', error);
    throw error;
  }

  // Definite signed-out states only: sign out and report no session.
  if (response.status === 401 || response.status === 403) {
    try { await logoutSession(); } catch (error) { console.error('Stale session cleanup failed', error); }
    return null;
  }
  // 5xx / unexpected non-ok: server is unavailable, not the user. Let the caller retry.
  if (!response.ok) {
    throw new Error(`Session check failed with status ${response.status}`);
  }

  const { session } = (await response.json()) as SessionPayload;
  if (validSession(session) && auth.currentUser?.uid === session.uid) {
    return session;
  }
  // Mismatched uid or malformed session: definite sign-out.
  try { await logoutSession(); } catch (error) { console.error('Stale session cleanup failed', error); }
  return null;
}

export async function logoutSession(): Promise<void> {
  setAccountStorageScope(null);
  let serverError: unknown;
  try {
    const response = await fetch('/api/auth/logout', {
      method: 'POST', credentials: 'same-origin', signal: AbortSignal.timeout(10000),
    });
    if (!response.ok) throw new Error(await readError(response, 'Server logout failed.'));
  } catch (error) { serverError = error; }
  await signOut(auth);
  if (serverError) throw serverError;
}
