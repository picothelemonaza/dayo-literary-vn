import assert from 'node:assert/strict';
import { once } from 'node:events';
import { test } from 'node:test';
import express from 'express';
import { installFirebaseAccountRoutes, type FirebaseAdminBundle } from './firebaseAccountRoutes.js';
import { requireAdmin, requireSession } from './serverAuth.js';
import { AccountServiceError } from './src/accountService.js';

test('Firebase session requires a recent authentication, not merely a fresh token', async () => {
  let authTime: number | undefined;
  let cookiesCreated = 0;
  const bundle = {
    auth: {
      verifyIdToken: async () => ({ uid: 'test-user', auth_time: authTime }),
      createSessionCookie: async () => { cookiesCreated++; return 'test-cookie'; },
    },
    db: {
      collection: () => ({ doc: () => ({ get: async () => ({ exists: true, data: () => ({ username: 'tester', email: 'tester@example.com', role: 'user' }) }) }) }),
    },
  } as unknown as FirebaseAdminBundle;
  const app = express();
  app.use(express.json());
  installFirebaseAccountRoutes(app, { admin: async () => bundle });
  const server = app.listen(0, '127.0.0.1');
  await once(server, 'listening');
  try {
    const address = server.address();
    assert.ok(address && typeof address !== 'string');
    const url = `http://127.0.0.1:${address.port}/api/auth/firebase/session`;
    const request = () => fetch(url, {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ idToken: 'test-token' }),
    });
    for (const value of [undefined, Math.floor(Date.now() / 1000) - 301, Math.floor(Date.now() / 1000) + 60]) {
      authTime = value;
      const response = await request();
      assert.equal(response.status, 401);
      assert.equal((await response.json()).code, 'RECENT_SIGN_IN_REQUIRED');
      assert.equal(response.headers.get('set-cookie'), null);
    }
    assert.equal(cookiesCreated, 0);
    authTime = Math.floor(Date.now() / 1000);
    const response = await request();
    assert.equal(response.status, 200);
    assert.match(response.headers.get('set-cookie') ?? '', /dayo_fb_session=/);
    assert.equal(cookiesCreated, 1);
  } finally {
    server.close();
    await once(server, 'close');
  }
});

function mockAccounts() {
  const documents = new Map<string, Record<string, unknown>>();
  const verifiedPasswords: unknown[] = [];
  const verifiedCookies: unknown[] = [];
  let token = { uid: 'console-user', email: 'owner@example.com', auth_time: Math.floor(Date.now() / 1000) };
  let revoked = false;
  let unavailable = false;
  let cookiesCreated = 0;
  const snapshot = (key: string) => ({ id: key.split('/')[1], exists: documents.has(key), data: () => documents.get(key) });
  const bundle = {
    auth: {
      verifyIdToken: async () => token,
      createSessionCookie: async () => { cookiesCreated++; return 'verified-cookie'; },
      verifySessionCookie: async (cookie: string, checkRevoked: boolean) => {
        verifiedCookies.push({ cookie, checkRevoked });
        if (unavailable) throw Object.assign(new Error('temporary network failure'), { code: 'auth/internal-error' });
        if (revoked || cookie !== 'verified-cookie') throw Object.assign(new Error('invalid'), { code: 'auth/session-cookie-revoked' });
        return token;
      },
    },
    db: {
      collection: (name: string) => ({ doc: (id: string) => ({ key: `${name}/${id}`, get: async () => snapshot(`${name}/${id}`) }) }),
      runTransaction: async (run: any) => {
        const writes: Array<() => void> = [];
        const result = await run({
          get: async (ref: any) => snapshot(ref.key),
          set: (ref: any, data: any) => writes.push(() => documents.set(ref.key, data)),
        });
        writes.forEach((write) => write());
        return result;
      },
    },
  } as unknown as FirebaseAdminBundle;
  const app = express();
  app.use(express.json());
  installFirebaseAccountRoutes(app, {
    admin: async () => bundle,
    passwordVerifier: async (input) => {
      verifiedPasswords.push(input);
      if (input.password !== 'correct-password') throw new AccountServiceError('INVALID_CREDENTIALS', 'incorrect');
    },
  });
  app.get('/protected', requireSession, (_req, res) => res.json({ session: res.locals.session }));
  app.get('/admin-only', requireAdmin, (_req, res) => res.json({ session: res.locals.session }));
  return { app, documents, verifiedPasswords, verifiedCookies, setRevoked: () => { revoked = true; }, setUnavailable: (value: boolean) => { unavailable = value; },
    setToken: (value: typeof token) => { token = value; }, cookiesCreated: () => cookiesCreated };
}

async function withServer(app: express.Express, run: (base: string) => Promise<void>) {
  const server = app.listen(0, '127.0.0.1');
  await once(server, 'listening');
  try {
    const address = server.address();
    assert.ok(address && typeof address !== 'string');
    await run(`http://127.0.0.1:${address.port}`);
  } finally {
    server.close();
    await once(server, 'close');
  }
}

test('bootstrap creates trusted admin atomically; cookie middleware uses stored roles and checks revocation', async () => {
  const previous = process.env.DAYO_FIREBASE_ADMIN_EMAIL;
  process.env.DAYO_FIREBASE_ADMIN_EMAIL = 'owner@example.com';
  const mock = mockAccounts();
  try {
    await withServer(mock.app, async (base) => {
      const response = await fetch(`${base}/api/auth/firebase/session`, {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ idToken: 'token', username: 'owner', role: 'admin' }),
      });
      assert.equal(response.status, 200);
      const session = (await response.json()).session;
      assert.equal(session.uid, 'console-user');
      assert.equal(session.role, 'admin');
      assert.equal(typeof session.loginAt, 'number');
      assert.equal(mock.documents.get('usernameReservations/owner')?.uid, 'console-user');
      const headers = { Cookie: 'dayo_fb_session=verified-cookie' };
      assert.equal((await fetch(`${base}/protected`, { headers: { Cookie: 'dayo_fb_session=invalid-cookie' } })).status, 401);
      assert.deepEqual((await (await fetch(`${base}/api/auth/firebase/session`, { headers })).json()).session, session);
      assert.equal((await fetch(`${base}/admin-only`, { headers })).status, 200);
      mock.documents.get('accountProfiles/console-user')!.role = 'user';
      assert.equal((await fetch(`${base}/admin-only`, { headers })).status, 403);
      assert.equal((await fetch(`${base}/protected`, { headers })).status, 200);
      mock.setUnavailable(true);
      assert.equal((await fetch(`${base}/protected`, { headers })).status, 503);
      mock.setUnavailable(false);
      assert.equal((await fetch(`${base}/protected`, { headers })).status, 200);
      assert.ok(mock.verifiedCookies.every((value: any) => value.checkRevoked === true));
      mock.setRevoked();
      assert.equal((await fetch(`${base}/protected`, { headers })).status, 401);
      assert.equal((await fetch(`${base}/protected`, { headers: { Cookie: 'dayo_access=legacy' } })).status, 401);
    });
  } finally {
    if (previous === undefined) delete process.env.DAYO_FIREBASE_ADMIN_EMAIL;
    else process.env.DAYO_FIREBASE_ADMIN_EMAIL = previous;
  }
});

test('bootstrap rejects username collisions before issuing cookie and never overrides an existing role', async () => {
  const mock = mockAccounts();
  const previousAllowed = process.env.DAYO_FIREBASE_ALLOWED_EMAILS;
  process.env.DAYO_FIREBASE_ALLOWED_EMAILS = 'owner@example.com';
  mock.documents.set('usernameReservations/taken', { uid: 'someone-else' });
  try { await withServer(mock.app, async (base) => {
    const post = (body: unknown) => fetch(`${base}/api/auth/firebase/session`, {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body),
    });
    const collision = await post({ idToken: 'token', username: 'taken' });
    assert.equal(collision.status, 409);
    assert.equal(collision.headers.get('set-cookie'), null);
    assert.equal(mock.cookiesCreated(), 0);
    assert.equal(mock.documents.has('accountProfiles/console-user'), false);
    const response = await post({ idToken: 'token', username: 'member', role: 'admin' });
    assert.equal(response.status, 200);
    assert.equal((await response.json()).session.role, 'user');
    const previous = process.env.DAYO_FIREBASE_ADMIN_EMAIL;
    process.env.DAYO_FIREBASE_ADMIN_EMAIL = 'owner@example.com';
    try {
      const existing = await post({ idToken: 'token' });
      assert.equal((await existing.json()).session.role, 'user');
    } finally {
      if (previous === undefined) delete process.env.DAYO_FIREBASE_ADMIN_EMAIL;
      else process.env.DAYO_FIREBASE_ADMIN_EMAIL = previous;
    }
  }); } finally {
    if (previousAllowed === undefined) delete process.env.DAYO_FIREBASE_ALLOWED_EMAILS;
    else process.env.DAYO_FIREBASE_ALLOWED_EMAILS = previousAllowed;
  }
});

test('resolve-login verifies mapped profile password, returns only email, rejects unknown users and rate limits', async () => {
  const mock = mockAccounts();
  mock.documents.set('usernameReservations/member', { uid: 'member-uid' });
  mock.documents.set('accountProfiles/member-uid', { username: 'member', email: 'member@dayo.invalid', role: 'user' });
  await withServer(mock.app, async (base) => {
    const request = (username: string, password = 'correct-password') => fetch(`${base}/api/auth/firebase/resolve-login`, {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ username, password }),
    });
    const response = await request('MEMBER');
    assert.equal(response.status, 200);
    assert.deepEqual(await response.json(), { email: 'member@dayo.invalid' });
    assert.deepEqual(mock.verifiedPasswords[0], { uid: 'member-uid', email: 'member@dayo.invalid', password: 'correct-password' });
    const missing = await request('unknown');
    assert.equal(missing.status, 401);
    const missingBody = await missing.json();
    assert.equal(missingBody.code, 'INVALID_CREDENTIALS');
    const wrong = await request('member', 'wrong-password');
    assert.equal(wrong.status, 401);
    assert.deepEqual(await wrong.json(), missingBody);
    for (let i = 0; i < 12; i++) await request('unknown');
    assert.equal((await request('member')).status, 429);
  });
});

test('email-only first sign-in bootstraps a usable username without requiring one in the payload', async () => {
  const mock = mockAccounts();
  const previousAllowed = process.env.DAYO_FIREBASE_ALLOWED_EMAILS;
  process.env.DAYO_FIREBASE_ALLOWED_EMAILS = 'owner@example.com';
  try { await withServer(mock.app, async (base) => {
    const response = await fetch(`${base}/api/auth/firebase/session`, {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ idToken: 'token' }),
    });
    assert.equal(response.status, 200);
    const { session } = await response.json();
    assert.match(session.username, /^user_[a-f0-9]{8}$/);
    assert.equal(mock.documents.get(`usernameReservations/${session.username}`)?.uid, session.uid);
  }); } finally {
    if (previousAllowed === undefined) delete process.env.DAYO_FIREBASE_ALLOWED_EMAILS;
    else process.env.DAYO_FIREBASE_ALLOWED_EMAILS = previousAllowed;
  }
});

test('public Firebase sign-up does not provision an uninvited account', async () => {
  const mock = mockAccounts();
  mock.setToken({ uid: 'outsider', email: 'outsider@example.com', auth_time: Math.floor(Date.now() / 1000) });
  await withServer(mock.app, async (base) => {
    const response = await fetch(`${base}/api/auth/firebase/session`, {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ idToken: 'token' }),
    });
    assert.equal(response.status, 403);
    assert.equal(mock.cookiesCreated(), 0);
    assert.equal(mock.documents.has('accountProfiles/outsider'), false);
  });
});
