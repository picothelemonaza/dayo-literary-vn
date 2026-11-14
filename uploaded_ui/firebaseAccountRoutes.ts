/**
 * Firebase account routes — SERVER ONLY. Never import this from `src/`.
 *
 * Installs three existing client contracts plus the session bootstrap they depend on:
 *
 *   POST  /api/auth/firebase/session   { idToken }  -> HttpOnly session cookie
 *   GET   /api/auth/firebase/session                -> { session }
 *   POST  /api/auth/firebase/logout                 -> clears the cookie
 *   POST  /api/auth/firebase/resolve-login { username, password } -> { email }
 *   POST  /api/auth/change-username    { username, password }
 *   POST  /api/auth/change-password    { currentPassword, newPassword }
 *   POST  /api/admin/accounts          { username, password, email?, displayName? }
 *   GET   /api/admin/accounts          ?limit&cursor
 *   PATCH /api/admin/accounts/:uid     { role?, legacyOwner? }
 *
 * Environment (read lazily, never written, never logged):
 *   FIREBASE_SERVICE_ACCOUNT_JSON   service-account key JSON. Required for anything to work.
 *   FIREBASE_WEB_API_KEY            Firebase *web* API key (public client value, not a secret).
 *                                   Required by the password re-authentication flows.
 *   FIREBASE_ACCOUNT_EMAIL_DOMAIN   Domain used for username-only accounts. Default `dayo.invalid`.
 *   DAYO_FIREBASE_ADMIN_EMAIL       Exact trusted email for initial admin profile creation.
 *
 * Security invariants:
 * - Identity comes only from a Firebase ID token verified by the Admin SDK; the session
 *   cookie is a Firebase session cookie verified with revocation checking. The legacy
 *   `dayo_access` env-cookie (serverAuth.ts) is NEVER read here and is not a Firebase ID.
 * - Role comes only from the stored `accountProfiles/{uid}.role` document. Token claims,
 *   request bodies and headers are never an authorization source. A missing or unreadable
 *   profile is never treated as admin.
 * - Changing a username or password re-authenticates with the current password first.
 *   If re-authentication is not configured the request fails; it is never skipped.
 * - No credential, ID token, refresh token or password is stored, logged or echoed.
 * - Admin-created accounts are always `role: 'user'`, `legacyOwner: false`.
 *   Console users bootstrap on first recent sign-in; only the trusted env email gets admin.
 *
 * If `firebase-admin` is not installed, or `FIREBASE_SERVICE_ACCOUNT_JSON` is absent, every
 * endpoint answers 503 with a stable code. No route falls back to a weaker check.
 */

import crypto from 'node:crypto';
import { cert, getApps, initializeApp, type ServiceAccount } from 'firebase-admin/app';
import { getAuth } from 'firebase-admin/auth';
import { getFirestore } from 'firebase-admin/firestore';
import type { Express, NextFunction, Request, Response } from 'express';
import {
  AccountServiceError,
  DEFAULT_ACCOUNT_POLICY,
  createIdentityToolkitAdapter,
} from './src/accountService.js';

// ---------------------------------------------------------------------------
// Admin SDK surface (structural subset, so no @types/firebase-admin is required)
// ---------------------------------------------------------------------------

export interface FirebaseAuthLike {
  verifyIdToken(idToken: string, checkRevoked?: boolean): Promise<{ uid: string; email?: string; auth_time?: number }>;
  createSessionCookie(idToken: string, options: { expiresIn: number }): Promise<string>;
  verifySessionCookie(cookie: string, checkRevoked?: boolean): Promise<{ uid: string; auth_time?: number; iat?: number }>;
  createUser(properties: {
    email: string;
    password: string;
    displayName?: string;
    disabled?: boolean;
  }): Promise<{ uid: string }>;
  updateUser(uid: string, properties: { password?: string }): Promise<unknown>;
  deleteUser(uid: string): Promise<void>;
  revokeRefreshTokens(uid: string): Promise<void>;
}

interface DocSnapshotLike {
  readonly id: string;
  exists: boolean;
  data(): Record<string, unknown> | undefined;
}

interface DocRefLike {
  readonly id: string;
  get(): Promise<DocSnapshotLike>;
}

interface QueryLike {
  orderBy(field: string, direction?: 'asc' | 'desc'): QueryLike;
  limit(count: number): QueryLike;
  startAfter(value: unknown): QueryLike;
  get(): Promise<{ docs: DocSnapshotLike[] }>;
}

interface CollectionLike extends QueryLike {
  doc(id?: string): DocRefLike;
}

interface TransactionLike {
  get(ref: DocRefLike): Promise<DocSnapshotLike>;
  set(ref: DocRefLike, data: Record<string, unknown>): TransactionLike;
  update(ref: DocRefLike, data: Record<string, unknown>): TransactionLike;
  delete(ref: DocRefLike): TransactionLike;
}

export interface FirebaseFirestoreLike {
  collection(name: string): CollectionLike;
  runTransaction<T>(run: (tx: TransactionLike) => Promise<T>): Promise<T>;
}

export interface FirebaseAdminBundle {
  auth: FirebaseAuthLike;
  db: FirebaseFirestoreLike;
}

export interface FirebaseAccountRouteOptions {
  /** Collection with one profile document per Auth uid. Matches accountService's default. */
  profilesCollection?: string;
  /** Collection with one atomic username claim per canonical username. */
  usernamesCollection?: string;
  /** Domain used to derive the sign-in email when the admin API is called without `email`. */
  emailDomain?: string;
  /** Lifetime of the HttpOnly session cookie. Clamped to 5 minutes .. 14 days. */
  sessionMaxAgeMs?: number;
  /** Test seam: resolve an Admin SDK bundle instead of importing `firebase-admin`. */
  admin?: () => Promise<FirebaseAdminBundle | null>;
  /**
   * Test seam: verify the current password out of band. Defaults to the Identity Toolkit
   * REST adapter. It must reject (throw) when the password is wrong; returning normally
   * means the password was verified.
   */
  passwordVerifier?: (input: { email: string; password: string; uid: string }) => Promise<void>;
}

// ---------------------------------------------------------------------------
// Constants
// ---------------------------------------------------------------------------

const COOKIE_NAME = 'dayo_fb_session';
const DEFAULT_EMAIL_DOMAIN = 'dayo.invalid';
const DEFAULT_SESSION_MS = 5 * 24 * 60 * 60 * 1000;
const MIN_SESSION_MS = 5 * 60 * 1000;
const MAX_SESSION_MS = 14 * 24 * 60 * 60 * 1000;
const DEFAULT_PAGE_SIZE = 50;
const MAX_PAGE_SIZE = 200;
const RATE_WINDOW_MS = 15 * 60 * 1000;
const RATE_LIMIT = 15;

const INSTALL_KEY = Symbol.for('dayo.firebaseAccountRoutes');

interface ResolvedConfig {
  profilesCollection: string;
  usernamesCollection: string;
  emailDomain: string;
  sessionMaxAgeMs: number;
}

// ---------------------------------------------------------------------------
// Errors
// ---------------------------------------------------------------------------

class HttpError extends Error {
  readonly status: number;
  readonly code: string;

  constructor(status: number, code: string, message: string) {
    super(message);
    this.name = 'HttpError';
    this.status = status;
    this.code = code;
  }
}

function unauthenticated(): HttpError {
  return new HttpError(401, 'UNAUTHENTICATED', 'Sign in is required.');
}

function forbidden(message = 'Administrator access is required.'): HttpError {
  return new HttpError(403, 'FORBIDDEN', message);
}

// ---------------------------------------------------------------------------
// Small helpers
// ---------------------------------------------------------------------------

function env(name: string): string {
  const value = process.env[name];
  return typeof value === 'string' ? value.trim() : '';
}

function asRecord(value: unknown): Record<string, unknown> {
  return value && typeof value === 'object' ? (value as Record<string, unknown>) : {};
}

function readString(source: unknown, key: string): string {
  const value = asRecord(source)[key];
  return typeof value === 'string' ? value : '';
}

function readCookie(req: Request, name: string): string | undefined {
  const header = req.headers.cookie;
  if (!header) return undefined;
  for (const part of header.split(';')) {
    const index = part.indexOf('=');
    if (index < 0) continue;
    if (part.slice(0, index).trim() !== name) continue;
    const raw = part.slice(index + 1).trim();
    try {
      return decodeURIComponent(raw);
    } catch {
      return undefined;
    }
  }
  return undefined;
}

function isHttps(req: Request): boolean {
  if (req.secure) return true;
  const forwarded = req.headers['x-forwarded-proto'];
  const value = Array.isArray(forwarded) ? forwarded[0] : forwarded;
  return typeof value === 'string' && value.split(',')[0].trim() === 'https';
}

function cookieOptions(req: Request, sessionMaxAgeMs: number) {
  return {
    httpOnly: true,
    sameSite: 'lax' as const,
    secure: isHttps(req),
    path: '/',
    maxAge: sessionMaxAgeMs,
  };
}

function noStore(_req: Request, res: Response, next: NextFunction): void {
  res.setHeader('Cache-Control', 'no-store');
  res.setHeader('Pragma', 'no-cache');
  next();
}

/**
 * Rejects browser cross-site writes. Non-browser callers (no Origin, no Sec-Fetch-Site)
 * are allowed; the cookie is HttpOnly + SameSite=Lax, which already blocks cross-site POST.
 */
function assertSameOrigin(req: Request): void {
  const site = req.headers['sec-fetch-site'];
  const siteValue = Array.isArray(site) ? site[0] : site;
  if (typeof siteValue === 'string' && siteValue === 'cross-site') {
    throw new HttpError(403, 'ORIGIN_MISMATCH', 'Cross-site request rejected.');
  }

  const origin = req.headers.origin;
  if (!origin) return;

  let originHost: string;
  try {
    originHost = new URL(origin).host.toLowerCase();
  } catch {
    throw new HttpError(403, 'ORIGIN_MISMATCH', 'Cross-site request rejected.');
  }

  const forwardedHost = req.headers['x-forwarded-host'];
  const hostHeader = req.headers.host;
  const candidates = [
    Array.isArray(forwardedHost) ? forwardedHost[0] : forwardedHost,
    Array.isArray(hostHeader) ? hostHeader[0] : hostHeader,
  ]
    .filter((value): value is string => typeof value === 'string' && value.length > 0)
    .map((value) => value.split(',')[0].trim().toLowerCase());

  if (!candidates.includes(originHost)) {
    throw new HttpError(403, 'ORIGIN_MISMATCH', 'Cross-site request rejected.');
  }
}

// Best-effort, process-local limiter. Keeps a hash, never the address itself.
const buckets = new Map<string, { count: number; resetAt: number }>();

function clientKey(req: Request, scope: string): string {
  const forwarded = req.headers['x-forwarded-for'];
  const raw = Array.isArray(forwarded) ? forwarded[0] : forwarded;
  const ip = (typeof raw === 'string' ? raw.split(',')[0].trim() : '') || req.ip || 'unknown';
  const digest = crypto.createHash('sha256').update(`${scope}:${ip}`, 'utf8').digest('base64url');
  return digest.slice(0, 22);
}

function consumeRateLimit(req: Request, scope: string): void {
  const key = clientKey(req, scope);
  const now = Date.now();
  if (buckets.size > 5000) {
    for (const [bucketKey, bucket] of buckets) {
      if (bucket.resetAt <= now) buckets.delete(bucketKey);
    }
  }
  const existing = buckets.get(key);
  if (!existing || existing.resetAt <= now) {
    buckets.set(key, { count: 1, resetAt: now + RATE_WINDOW_MS });
    return;
  }
  existing.count += 1;
  if (existing.count > RATE_LIMIT) {
    throw new HttpError(429, 'RATE_LIMITED', 'Too many attempts. Try again later.');
  }
}

function handler(run: (req: Request, res: Response) => Promise<void>) {
  return (req: Request, res: Response): void => {
    if (!res.headersSent) {
      res.setHeader('Cache-Control', 'no-store');
      res.setHeader('Pragma', 'no-cache');
    }
    run(req, res).catch((error: unknown) => {
      if (res.headersSent) return;
      if (error instanceof HttpError) {
        res.status(error.status).json({ error: error.message, code: error.code });
        return;
      }
      console.error('[firebase-account] unexpected failure');
      res.status(500).json({ error: 'The request could not be completed.', code: 'INTERNAL' });
    });
  };
}

// ---------------------------------------------------------------------------
// Profile document handling
// ---------------------------------------------------------------------------

type AccountRole = 'admin' | 'user';

export interface AccountProfileRecord {
  uid: string;
  username: string;
  email: string;
  displayName: string;
  role: AccountRole;
  legacyOwner: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface FirebaseSession {
  uid: string;
  username: string;
  role: AccountRole;
  loginAt: number;
}

export interface FirebaseActor {
  uid: string;
  profile: AccountProfileRecord;
  session: FirebaseSession;
}

/** Uses the installer belonging to this Express app; never accepts the legacy cookie. */
export async function readFirebaseActor(req: Request): Promise<FirebaseActor> {
  const resolver = req.app.locals.readFirebaseActor;
  if (typeof resolver !== 'function') {
    throw new HttpError(503, 'FIREBASE_UNAVAILABLE', 'Firebase account service is not configured on this server.');
  }
  return resolver(req);
}

export async function readFirebaseSession(req: Request): Promise<FirebaseSession> {
  return (await readFirebaseActor(req)).session;
}

export function sendFirebaseAuthError(res: Response, error: unknown): void {
  const status = error instanceof HttpError ? error.status : 503;
  res.setHeader('Cache-Control', 'no-store');
  res.status(status).json({
    error: error instanceof HttpError ? error.message : 'Firebase account service is unavailable.',
    code: error instanceof HttpError ? error.code : 'FIREBASE_UNAVAILABLE',
  });
}

function toIso(value: unknown): string {
  if (typeof value === 'string' && value) return value;
  if (value instanceof Date && Number.isFinite(value.getTime())) return value.toISOString();
  const candidate = asRecord(value);
  if (typeof candidate.toDate === 'function') {
    const date = (candidate.toDate as () => unknown)();
    if (date instanceof Date && Number.isFinite(date.getTime())) return date.toISOString();
  }
  return '';
}

/** Returns null when the document exists but cannot describe an account. */
function parseProfile(uid: string, data: unknown): AccountProfileRecord | null {
  const source = asRecord(data);
  const username = readString(source, 'username').trim().toLowerCase();
  const email = readString(source, 'email').trim().toLowerCase();
  if (!username || !email) return null;
  return {
    uid,
    username,
    email,
    displayName: readString(source, 'displayName').trim() || username,
    role: source.role === 'admin' ? 'admin' : 'user',
    legacyOwner: source.legacyOwner === true,
    createdAt: toIso(source.createdAt),
    updatedAt: toIso(source.updatedAt),
  };
}

function publicProfile(profile: AccountProfileRecord) {
  return {
    uid: profile.uid,
    username: profile.username,
    email: profile.email,
    displayName: profile.displayName,
    role: profile.role,
    legacyOwner: profile.legacyOwner,
    createdAt: profile.createdAt,
    updatedAt: profile.updatedAt,
  };
}

// ---------------------------------------------------------------------------
// Validation (shared rule source: accountService's policy)
// ---------------------------------------------------------------------------

function normalizeUsername(raw: unknown): string {
  if (typeof raw !== 'string') {
    throw new HttpError(400, 'VALIDATION', 'A username is required.');
  }
  const username = raw.trim().toLowerCase();
  const { usernameMinLength, usernameMaxLength, usernamePattern } = DEFAULT_ACCOUNT_POLICY;
  usernamePattern.lastIndex = 0;
  const matches = usernamePattern.test(username);
  usernamePattern.lastIndex = 0;
  if (
    username.length < usernameMinLength ||
    username.length > usernameMaxLength ||
    !matches
  ) {
    throw new HttpError(
      400,
      'VALIDATION',
      `Username must be ${usernameMinLength}-${usernameMaxLength} characters: lowercase letters, digits and underscores.`
    );
  }
  return username;
}

function validatePassword(raw: unknown, username: string): string {
  if (typeof raw !== 'string') {
    throw new HttpError(400, 'WEAK_PASSWORD', 'A password is required.');
  }
  if (!raw.length) {
    throw new HttpError(
      400,
      'WEAK_PASSWORD',
      'A password is required.'
    );
  }
  return raw;
}

function normalizeEmail(raw: string): string {
  const email = raw.trim().toLowerCase();
  if (email.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    throw new HttpError(400, 'VALIDATION', 'The email address is not valid.');
  }
  return email;
}

function requirePasswordField(raw: unknown): string {
  if (typeof raw !== 'string' || !raw) {
    throw new HttpError(400, 'VALIDATION', 'The current password is required.');
  }
  return raw;
}

// ---------------------------------------------------------------------------
// Admin SDK loading
// ---------------------------------------------------------------------------

let dependencyWarned = false;

function warnOnce(message: string): void {
  if (dependencyWarned) return;
  dependencyWarned = true;
  console.warn(`[firebase-account] ${message} — Firebase account routes answer 503.`);
}

async function loadAdminSdk(): Promise<FirebaseAdminBundle | null> {
  const raw = env('FIREBASE_SERVICE_ACCOUNT_JSON');
  const emulatorProject = env('GCLOUD_PROJECT');
  const emulatorOnly = process.env.NODE_ENV !== 'production'
    && emulatorProject.startsWith('demo-')
    && Boolean(env('FIREBASE_AUTH_EMULATOR_HOST'))
    && Boolean(env('FIRESTORE_EMULATOR_HOST'));
  if (!raw && !emulatorOnly) {
    warnOnce('FIREBASE_SERVICE_ACCOUNT_JSON is not set');
    return null;
  }

  let serviceAccount: unknown;
  try {
    serviceAccount = emulatorOnly ? {} : JSON.parse(raw);
  } catch {
    warnOnce('FIREBASE_SERVICE_ACCOUNT_JSON is not valid JSON');
    return null;
  }
  if (!serviceAccount || typeof serviceAccount !== 'object') {
    warnOnce('FIREBASE_SERVICE_ACCOUNT_JSON is not an object');
    return null;
  }

  try {
    const existing = getApps().find((candidate) => candidate.name === 'dayo-accounts');
    const app =
      existing ??
      initializeApp({
        ...(emulatorOnly
          ? { projectId: emulatorProject }
          : { credential: cert(serviceAccount as ServiceAccount) }),
      }, 'dayo-accounts');
    const auth = getAuth(app);
    const db = getFirestore(app);
    return { auth, db };
  } catch (error) {
    warnOnce('firebase-admin could not initialise');
    return null;
  }
}

// ---------------------------------------------------------------------------
// Install
// ---------------------------------------------------------------------------

export function installFirebaseAccountRoutes(
  app: Express,
  options: FirebaseAccountRouteOptions = {}
): void {
  const target = app as unknown as Record<symbol, unknown>;
  if (target[INSTALL_KEY]) return;
  target[INSTALL_KEY] = true;

  const config = resolveConfig(options);

  let adminPromise: Promise<FirebaseAdminBundle | null> | null = null;
  const admin = (): Promise<FirebaseAdminBundle | null> => {
    if (!adminPromise) {
      adminPromise = options.admin ? options.admin() : loadAdminSdk();
    }
    return adminPromise;
  };

  const requireAdmin = async (): Promise<FirebaseAdminBundle> => {
    const bundle = await admin();
    if (!bundle) {
      throw new HttpError(
        503,
        'FIREBASE_UNAVAILABLE',
        'Firebase account service is not configured on this server.'
      );
    }
    return bundle;
  };

  const storeCall = async <T>(label: string, run: () => Promise<T>): Promise<T> => {
    try {
      return await run();
    } catch (error) {
      if (error instanceof HttpError) throw error;
      console.error(`[firebase-account] ${label} failed`);
      throw new HttpError(502, 'ACCOUNT_STORE_UNAVAILABLE', 'The account store is unavailable.');
    }
  };

  const identityCall = async <T>(label: string, run: () => Promise<T>): Promise<T> => {
    try {
      return await run();
    } catch (error) {
      if (error instanceof HttpError) throw error;
      console.error(`[firebase-account] ${label} failed`);
      throw new HttpError(502, 'IDENTITY_UNAVAILABLE', 'The identity service is unavailable.');
    }
  };

  const readProfile = async (
    db: FirebaseFirestoreLike,
    uid: string
  ): Promise<AccountProfileRecord | null> => {
    const snapshot = await storeCall('firestore.readProfile', () =>
      db.collection(config.profilesCollection).doc(uid).get()
    );
    if (!snapshot || !snapshot.exists) return null;
    return parseProfile(uid, snapshot.data());
  };

  /** Verified uid + stored profile. The only path from a request to an actor. */
  const loadActor = async (
    req: Request
  ): Promise<FirebaseActor> => {
    const cookie = readCookie(req, COOKIE_NAME);
    if (!cookie) throw unauthenticated();
    const bundle = await requireAdmin();

    let decoded: { uid: string; auth_time?: number; iat?: number } | null = null;
    try {
      decoded = await bundle.auth.verifySessionCookie(cookie, true);
    } catch (error) {
      const code = String((error as { code?: unknown })?.code || '');
      if (!['auth/argument-error', 'auth/invalid-session-cookie', 'auth/session-cookie-expired', 'auth/session-cookie-revoked', 'auth/user-disabled', 'auth/user-not-found', 'auth/invalid-credential'].includes(code)) {
        throw new HttpError(503, 'IDENTITY_UNAVAILABLE', 'The identity service is temporarily unavailable.');
      }
      decoded = null;
    }
    if (!decoded || !decoded.uid) throw unauthenticated();

    const profile = await readProfile(bundle.db, decoded.uid);
    if (!profile) {
      throw new HttpError(
        403,
        'FORBIDDEN',
        'This sign-in has no account profile and cannot be used yet.'
      );
    }
    if (profile.uid !== decoded.uid) throw unauthenticated();
    return { uid: decoded.uid, profile, session: {
      uid: decoded.uid, username: profile.username, role: profile.role,
      loginAt: (decoded.auth_time ?? decoded.iat ?? 0) * 1000,
    } };
  };

  app.locals.readFirebaseActor = loadActor;

  /** Admin is decided by the stored profile only — never by a token claim or a request field. */
  const loadAdminActor = async (
    req: Request
  ): Promise<{ uid: string; profile: AccountProfileRecord }> => {
    const actor = await loadActor(req);
    if (actor.profile.role !== 'admin') throw forbidden();
    return actor;
  };

  const verifyPassword = async (input: {
    email: string;
    password: string;
    uid: string;
  }): Promise<void> => {
    try {
      if (options.passwordVerifier) {
        await options.passwordVerifier(input);
        return;
      }

      const apiKey = env('FIREBASE_WEB_API_KEY');
      if (!apiKey) {
        throw new HttpError(
          503,
          'PASSWORD_REAUTH_UNAVAILABLE',
          'Password re-authentication is not configured on this server.'
        );
      }

      const emulatorHost = env('FIREBASE_AUTH_EMULATOR_HOST');
      const identity = createIdentityToolkitAdapter({
        apiKey,
        ...(process.env.NODE_ENV !== 'production' && env('GCLOUD_PROJECT').startsWith('demo-') && emulatorHost
          ? { baseUrl: `http://${emulatorHost}/identitytoolkit.googleapis.com/v1` }
          : {}),
      });
      // Tokens returned here are intentionally dropped: only the proven uid is used.
      const result = await identity.signInWithPassword({
        email: input.email,
        password: input.password,
      });
      if (!result || result.uid !== input.uid) {
        throw new HttpError(401, 'INVALID_CREDENTIALS', 'The current password is incorrect.');
      }
    } catch (error) {
      if (error instanceof HttpError) throw error;
      if (error instanceof AccountServiceError) {
        if (error.code === 'RATE_LIMITED') {
          throw new HttpError(429, 'RATE_LIMITED', 'Too many attempts. Try again later.');
        }
        if (error.status === 401 || error.status === 400) {
          throw new HttpError(401, 'INVALID_CREDENTIALS', 'The current password is incorrect.');
        }
      }
      console.error('[firebase-account] password re-authentication failed');
      throw new HttpError(502, 'IDENTITY_UNAVAILABLE', 'The identity service is unavailable.');
    }
  };

  app.post('/api/auth/firebase/resolve-login', noStore, handler(async (req, res) => {
    assertSameOrigin(req);
    consumeRateLimit(req, 'firebase-resolve-login');
    const invalid = () => new HttpError(401, 'INVALID_CREDENTIALS', 'The username or password is incorrect.');
    let username: string;
    try { username = normalizeUsername(asRecord(req.body).username); } catch { throw invalid(); }
    const password = readString(req.body, 'password');
    if (!password) throw invalid();
    const bundle = await requireAdmin();
    const claim = await storeCall('firestore.resolveUsername', () =>
      bundle.db.collection(config.usernamesCollection).doc(username).get());
    const uid = claim.exists ? readString(claim.data(), 'uid') : '';
    const profile = uid ? await readProfile(bundle.db, uid) : null;
    if (!profile || profile.username !== username) throw invalid();
    try { await verifyPassword({ uid, email: profile.email, password }); }
    catch (error) {
      if (error instanceof HttpError && error.status === 401) throw invalid();
      throw error;
    }
    res.json({ email: profile.email });
  }));

  const bootstrapProfile = async (
    bundle: FirebaseAdminBundle,
    decoded: { uid: string; email?: string },
    requestedUsername: unknown
  ): Promise<AccountProfileRecord> => {
    const existing = await readProfile(bundle.db, decoded.uid);
    if (existing) return existing;
    if (!decoded.email) throw forbidden('This sign-in has no account email.');
    const email = normalizeEmail(decoded.email);
    const allowedEmails = [env('DAYO_FIREBASE_ADMIN_EMAIL'), ...env('DAYO_FIREBASE_ALLOWED_EMAILS').split(',')]
      .map((value) => value.trim().toLowerCase()).filter(Boolean);
    if (!allowedEmails.includes(email)) throw forbidden('This account has not been invited.');
    const suffix = crypto.createHash('sha256').update(decoded.uid).digest('hex').slice(0, 8);
    const username = normalizeUsername(requestedUsername ?? `user_${suffix}`);
    return storeCall('firestore.bootstrapProfile', () => bundle.db.runTransaction(async (tx) => {
      const profileRef = bundle.db.collection(config.profilesCollection).doc(decoded.uid);
      const usernameRef = bundle.db.collection(config.usernamesCollection).doc(username);
      const stored = await tx.get(profileRef);
      const claimed = await tx.get(usernameRef);
      if (stored.exists) {
        const profile = parseProfile(decoded.uid, stored.data());
        if (!profile) throw forbidden('This account profile cannot be used.');
        return profile;
      }
      if (claimed.exists && readString(claimed.data(), 'uid') !== decoded.uid) {
        throw new HttpError(409, 'USERNAME_TAKEN', 'That username is already taken.');
      }
      const now = new Date().toISOString();
      const profile: AccountProfileRecord = {
        uid: decoded.uid, username, email, displayName: username,
        role: env('DAYO_FIREBASE_ADMIN_EMAIL').toLowerCase() === email ? 'admin' : 'user',
        legacyOwner: false, createdAt: now, updatedAt: now,
      };
      if (!claimed.exists) tx.set(usernameRef, { uid: decoded.uid, createdAt: now });
      tx.set(profileRef, { ...profile });
      return profile;
    }));
  };

  // -------------------------------------------------------------------------
  // Session
  // -------------------------------------------------------------------------

  app.post(
    '/api/auth/firebase/session',
    noStore,
    handler(async (req, res) => {
      assertSameOrigin(req);
      consumeRateLimit(req, 'firebase-session');

      const bundle = await requireAdmin();
      const header = req.headers.authorization;
      const bearer =
        typeof header === 'string' ? /^Bearer\s+(.+)$/i.exec(header.trim())?.[1]?.trim() : '';
      const idToken = bearer || readString(req.body, 'idToken');
      if (!idToken) {
        throw new HttpError(400, 'MISSING_ID_TOKEN', 'A Firebase ID token is required.');
      }

      let decoded: { uid: string; email?: string; auth_time?: number } | null = null;
      try {
        decoded = await bundle.auth.verifyIdToken(idToken, true);
      } catch {
        decoded = null;
      }
      if (!decoded || !decoded.uid) {
        throw new HttpError(401, 'INVALID_ID_TOKEN', 'The ID token is invalid or has expired.');
      }
      const authTime = decoded.auth_time;
      const nowSeconds = Math.floor(Date.now() / 1000);
      if (typeof authTime !== 'number' || !Number.isFinite(authTime) || authTime > nowSeconds || nowSeconds - authTime > 300) {
        throw new HttpError(401, 'RECENT_SIGN_IN_REQUIRED', 'Sign in again before starting a session.');
      }

      const profile = await bootstrapProfile(bundle, decoded, asRecord(req.body).username);
      let sessionCookie: string;
      try {
        sessionCookie = await bundle.auth.createSessionCookie(idToken, {
          expiresIn: config.sessionMaxAgeMs,
        });
      } catch {
        throw new HttpError(
          401,
          'INVALID_ID_TOKEN',
          'The ID token cannot be exchanged for a session; request a fresh one.'
        );
      }

      res.cookie(COOKIE_NAME, sessionCookie, cookieOptions(req, config.sessionMaxAgeMs));

      res.json({
        session: {
          uid: decoded.uid,
          username: profile.username,
          role: profile.role,
          loginAt: authTime * 1000,
        },
      });
    })
  );

  app.get(
    '/api/auth/firebase/session',
    noStore,
    handler(async (req, res) => {
      const actor = await loadActor(req);
      res.json({ session: actor.session });
    })
  );

  app.post(
    '/api/auth/firebase/logout',
    noStore,
    handler(async (req, res) => {
      assertSameOrigin(req);
      res.clearCookie(COOKIE_NAME, { path: '/' });
      res.json({ ok: true });
    })
  );

  // -------------------------------------------------------------------------
  // Self-service
  // -------------------------------------------------------------------------

  app.post(
    '/api/auth/change-username',
    noStore,
    handler(async (req, res) => {
      assertSameOrigin(req);
      consumeRateLimit(req, 'change-username');

      const actor = await loadActor(req);
      const body = asRecord(req.body);
      const nextUsername = normalizeUsername(body.username ?? body.newUsername);
      const currentPassword = requirePasswordField(body.password ?? body.currentPassword);

      await verifyPassword({
        email: actor.profile.email,
        password: currentPassword,
        uid: actor.uid,
      });

      if (nextUsername === actor.profile.username) {
        res.json({ ok: true, message: 'That is already your username.', account: publicProfile(actor.profile) });
        return;
      }

      const bundle = await requireAdmin();
      const updated = await storeCall('firestore.changeUsername', () =>
        bundle.db.runTransaction<AccountProfileRecord>(async (tx) => {
          const profileRef = bundle.db.collection(config.profilesCollection).doc(actor.uid);
          const nextRef = bundle.db.collection(config.usernamesCollection).doc(nextUsername);
          const previousRef = bundle.db
            .collection(config.usernamesCollection)
            .doc(actor.profile.username);

          // Firestore transactions require every read before the first write.
          const profileSnapshot = await tx.get(profileRef);
          const nextSnapshot = await tx.get(nextRef);
          const previousSnapshot = await tx.get(previousRef);

          if (!profileSnapshot.exists) throw forbidden('This account has no profile.');
          const current = parseProfile(actor.uid, profileSnapshot.data());
          if (!current) throw forbidden('This account profile cannot be used.');
          if (current.username === nextUsername) return current;
          if (current.username !== actor.profile.username) {
            throw new HttpError(409, 'CONFLICT', 'The username changed. Try again.');
          }

          if (nextSnapshot.exists) {
            const owner = readString(nextSnapshot.data(), 'uid');
            if (owner !== actor.uid) {
              throw new HttpError(409, 'USERNAME_TAKEN', 'That username is already taken.');
            }
          }

          const now = new Date();
          if (!nextSnapshot.exists) {
            tx.set(nextRef, { uid: actor.uid, createdAt: now });
          }
          tx.update(profileRef, { username: nextUsername, updatedAt: now });
          if (previousSnapshot.exists && readString(previousSnapshot.data(), 'uid') === actor.uid) {
            tx.delete(previousRef);
          }

          return { ...current, username: nextUsername, updatedAt: now.toISOString() };
        })
      );

      res.json({
        ok: true,
        message: 'Username updated.',
        account: publicProfile(updated),
      });
    })
  );

  app.post(
    '/api/auth/change-password',
    noStore,
    handler(async (req, res) => {
      assertSameOrigin(req);
      consumeRateLimit(req, 'change-password');

      const actor = await loadActor(req);
      const body = asRecord(req.body);
      const currentPassword = requirePasswordField(body.currentPassword);
      const newPassword = validatePassword(body.newPassword, actor.profile.username);

      if (newPassword === currentPassword) {
        throw new HttpError(400, 'VALIDATION', 'The new password must differ from the current one.');
      }

      await verifyPassword({
        email: actor.profile.email,
        password: currentPassword,
        uid: actor.uid,
      });

      const bundle = await requireAdmin();
      await identityCall('auth.updateUser', () =>
        bundle.auth.updateUser(actor.uid, { password: newPassword })
      );

      if (body.signOutOtherDevices === true) {
        await identityCall('auth.revokeRefreshTokens', () =>
          bundle.auth.revokeRefreshTokens(actor.uid)
        );
        res.clearCookie(COOKIE_NAME, { path: '/' });
        res.json({
          ok: true,
          message: 'Password updated. Other sessions were signed out; sign in again.',
          sessionEnded: true,
        });
        return;
      }

      res.json({ ok: true, message: 'Password updated.' });
    })
  );

  // -------------------------------------------------------------------------
  // Admin
  // -------------------------------------------------------------------------

  app.post(
    '/api/admin/accounts',
    noStore,
    handler(async (req, res) => {
      assertSameOrigin(req);
      consumeRateLimit(req, 'admin-create-account');

      await loadAdminActor(req);

      const body = asRecord(req.body);
      const username = normalizeUsername(body.username);
      const password = validatePassword(body.password, username);
      const email =
        typeof body.email === 'string' && body.email.trim()
          ? normalizeEmail(body.email)
          : normalizeEmail(`${username}@${config.emailDomain}`);
      const displayName =
        typeof body.displayName === 'string' && body.displayName.trim()
          ? body.displayName.trim().slice(0, 80)
          : username;

      const bundle = await requireAdmin();

      let created: { uid: string } | null = null;
      try {
        created = await bundle.auth.createUser({ email, password, displayName });
      } catch (error) {
        const code = asRecord(error).code;
        if (code === 'auth/email-already-exists') {
          throw new HttpError(409, 'EMAIL_TAKEN', 'That email address is already in use.');
        }
        if (code === 'auth/invalid-password' || code === 'auth/weak-password') {
          throw new HttpError(400, 'WEAK_PASSWORD', 'Firebase rejected that password.');
        }
        if (error instanceof HttpError) throw error;
        console.error('[firebase-account] auth.createUser failed');
        throw new HttpError(502, 'IDENTITY_UNAVAILABLE', 'The identity service is unavailable.');
      }

      if (!created || !created.uid) {
        throw new HttpError(502, 'IDENTITY_UNAVAILABLE', 'The identity service returned no uid.');
      }

      const uid = created.uid;

      try {
        const profile = await storeCall('firestore.createAccountProfile', () =>
          bundle.db.runTransaction<AccountProfileRecord>(async (tx) => {
            const usernameRef = bundle.db.collection(config.usernamesCollection).doc(username);
            const profileRef = bundle.db.collection(config.profilesCollection).doc(uid);

            const claimed = await tx.get(usernameRef);
            const existingProfile = await tx.get(profileRef);

            if (claimed.exists) {
              throw new HttpError(409, 'USERNAME_TAKEN', 'That username is already taken.');
            }
            if (existingProfile.exists) {
              throw new HttpError(409, 'CONFLICT', 'That account already exists.');
            }

            const now = new Date();
            const record: AccountProfileRecord = {
              uid,
              username,
              email,
              displayName,
              // New accounts never inherit admin or legacy ownership.
              role: 'user',
              legacyOwner: false,
              createdAt: now.toISOString(),
              updatedAt: now.toISOString(),
            };

            tx.set(usernameRef, { uid, createdAt: now });
            tx.set(profileRef, {
              uid,
              username,
              email,
              displayName,
              role: record.role,
              legacyOwner: record.legacyOwner,
              createdAt: now,
              updatedAt: now,
            });
            return record;
          })
        );

        res.status(201).json({
          ok: true,
          message: 'Account created.',
          account: publicProfile(profile),
        });
      } catch (error) {
        let rollbackFailed = false;
        try {
          await bundle.auth.deleteUser(uid);
        } catch {
          rollbackFailed = true;
        }
        if (rollbackFailed) {
          console.error('[firebase-account] could not roll back an Auth user after a failed create.');
          throw new HttpError(
            500,
            'ROLLBACK_FAILED',
            'The account could not be created or cleaned up. Manual cleanup is required.'
          );
        }
        throw error;
      }
    })
  );

  app.get(
    '/api/admin/accounts',
    noStore,
    handler(async (req, res) => {
      await loadAdminActor(req);

      const rawLimit = Number.parseInt(String(req.query.limit ?? ''), 10);
      const limit =
        Number.isFinite(rawLimit) && rawLimit > 0
          ? Math.min(rawLimit, MAX_PAGE_SIZE)
          : DEFAULT_PAGE_SIZE;
      const cursor = typeof req.query.cursor === 'string' ? req.query.cursor.trim() : '';

      const bundle = await requireAdmin();
      const snapshot = await storeCall('firestore.listAccounts', () => {
        let query = bundle.db.collection(config.profilesCollection).orderBy('username', 'asc');
        if (cursor) query = query.startAfter(cursor);
        return query.limit(limit + 1).get();
      });

      const documents = Array.isArray(snapshot?.docs) ? snapshot.docs : [];
      const page = documents.slice(0, limit);
      const accounts = page
        .map((document) => parseProfile(document.id, document.data()))
        .filter((profile): profile is AccountProfileRecord => profile !== null)
        .map(publicProfile);

      const nextCursor =
        documents.length > limit && accounts.length > 0
          ? accounts[accounts.length - 1].username
          : null;

      res.json({ accounts, nextCursor });
    })
  );

  app.patch(
    '/api/admin/accounts/:uid',
    noStore,
    handler(async (req, res) => {
      assertSameOrigin(req);

      const actor = await loadAdminActor(req);
      const targetUid = typeof req.params.uid === 'string' ? req.params.uid.trim() : '';
      if (!targetUid) {
        throw new HttpError(400, 'VALIDATION', 'A target uid is required.');
      }

      const body = asRecord(req.body);
      const hasRole = body.role !== undefined;
      const hasLegacy = body.legacyOwner !== undefined;
      if (!hasRole && !hasLegacy) {
        throw new HttpError(400, 'VALIDATION', 'Nothing to update.');
      }
      if (hasRole && body.role !== 'admin' && body.role !== 'user') {
        throw new HttpError(400, 'VALIDATION', 'The role must be "admin" or "user".');
      }
      if (hasLegacy && typeof body.legacyOwner !== 'boolean') {
        throw new HttpError(400, 'VALIDATION', 'legacyOwner must be a boolean.');
      }
      if (hasRole && targetUid === actor.uid && body.role !== 'admin') {
        throw new HttpError(
          403,
          'FORBIDDEN',
          'You cannot remove your own administrator role.'
        );
      }

      const bundle = await requireAdmin();
      const updated = await storeCall('firestore.patchAccountProfile', () =>
        bundle.db.runTransaction<AccountProfileRecord>(async (tx) => {
          const profileRef = bundle.db.collection(config.profilesCollection).doc(targetUid);
          const snapshot = await tx.get(profileRef);
          if (!snapshot.exists) {
            throw new HttpError(404, 'NOT_FOUND', 'Account not found.');
          }
          const current = parseProfile(targetUid, snapshot.data());
          if (!current) throw new HttpError(404, 'NOT_FOUND', 'Account not found.');

          const patch: Record<string, unknown> = { updatedAt: new Date() };
          if (hasRole) patch.role = body.role;
          if (hasLegacy) patch.legacyOwner = body.legacyOwner;
          tx.update(profileRef, patch);

          return {
            ...current,
            role: hasRole ? (body.role as AccountRole) : current.role,
            legacyOwner: hasLegacy ? (body.legacyOwner as boolean) : current.legacyOwner,
            updatedAt: new Date().toISOString(),
          };
        })
      );

      res.json({ ok: true, account: publicProfile(updated) });
    })
  );
}

// ---------------------------------------------------------------------------
// Config
// ---------------------------------------------------------------------------

function resolveConfig(options: FirebaseAccountRouteOptions): ResolvedConfig {
  const profilesCollection = (options.profilesCollection ?? 'accountProfiles').trim();
  const usernamesCollection = (options.usernamesCollection ?? 'usernameReservations').trim();
  if (!profilesCollection || !usernamesCollection) {
    throw new Error('firebaseAccountRoutes: collection names must not be empty.');
  }

  const emailDomain = (
    options.emailDomain ||
    env('FIREBASE_ACCOUNT_EMAIL_DOMAIN') ||
    DEFAULT_EMAIL_DOMAIN
  )
    .trim()
    .toLowerCase();
  if (!/^[a-z0-9]([a-z0-9-]*[a-z0-9])?(\.[a-z0-9]([a-z0-9-]*[a-z0-9])?)+$/.test(emailDomain)) {
    throw new Error('firebaseAccountRoutes: FIREBASE_ACCOUNT_EMAIL_DOMAIN is not a valid domain.');
  }

  const requested = options.sessionMaxAgeMs ?? DEFAULT_SESSION_MS;
  const sessionMaxAgeMs = Math.min(Math.max(requested, MIN_SESSION_MS), MAX_SESSION_MS);

  return { profilesCollection, usernamesCollection, emailDomain, sessionMaxAgeMs };
}
