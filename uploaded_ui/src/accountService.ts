/**
 * Account management for Firebase Authentication + Firestore.
 *
 * Transport is REST (Identity Toolkit v1, Firestore v1) behind explicitly injected
 * adapter interfaces. No credential is read from the environment or hard-coded, and
 * nothing performs a network call at import time or at service construction time.
 *
 * Security contract:
 * - `reserveUsername` MUST be one atomic compare-and-set. The service claims a username
 *   before it writes any profile and never trusts a read-then-write check.
 * - Every method that accepts a session re-verifies its ID token through the injected
 *   asynchronous `verifySession` dependency, then derives the actor's role from the stored
 *   profile. `session.role` is a display hint and is never used for authorization.
 * - Creating an account requires an actor that both `verifySession` and the stored profile
 *   confirm as an admin. New accounts are always plain users without the legacy flag; no
 *   username grants a role.
 * - A rename only rewrites Firestore metadata. The Firebase Auth uid is never recreated,
 *   so records keyed by uid keep their owner.
 * - Passwords only travel to the identity adapter. They are never stored, logged, or
 *   returned by this module.
 */

export type AccountRole = 'admin' | 'user';

export interface AccountProfile {
  uid: string;
  username: string;
  email: string;
  displayName: string;
  role: AccountRole;
  /** Marks the account that inherits pre-existing ("legacy") data. Metadata only. */
  legacyOwner: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface AccountSession {
  uid: string;
  username: string;
  email: string;
  /** Untrusted display hint. Authorization always re-reads the stored profile. */
  role: AccountRole;
  idToken: string;
  refreshToken?: string;
  expiresAt: string;
}

export interface CreateAccountInput {
  username: string;
  email: string;
  password: string;
  displayName?: string;
}

export interface LoginInput {
  /** Username or email address. */
  username: string;
  password: string;
}

export interface ChangeUsernameInput {
  newUsername: string;
  /** Re-authenticates the owner before the rename. Never stored or returned. */
  currentPassword: string;
}

export interface ChangePasswordInput {
  currentPassword: string;
  newPassword: string;
}

export interface AccountPolicy {
  usernameMinLength: number;
  usernameMaxLength: number;
  usernamePattern: RegExp;
  passwordMinLength: number;
  passwordMaxLength: number;
}

/**
 * Usernames are data, not credentials. No username is reserved for an admin or a legacy
 * owner: creation always yields a plain user, and both attributes are granted only by an
 * admin through `setRole` / `setLegacyOwner`.
 */
export const DEFAULT_ACCOUNT_POLICY: AccountPolicy = Object.freeze({
  usernameMinLength: 3,
  usernameMaxLength: 24,
  usernamePattern: /^[a-z0-9_]+$/,
  passwordMinLength: 8,
  passwordMaxLength: 128,
});

export type AccountServiceErrorCode =
  | 'VALIDATION'
  | 'USERNAME_TAKEN'
  | 'EMAIL_TAKEN'
  | 'CONFLICT'
  | 'INVALID_CREDENTIALS'
  | 'UNAUTHENTICATED'
  | 'FORBIDDEN'
  | 'NOT_FOUND'
  | 'WEAK_PASSWORD'
  | 'RATE_LIMITED'
  | 'ADAPTER_FAILURE'
  | 'ROLLBACK_FAILED';

const STATUS_BY_CODE: Record<AccountServiceErrorCode, number> = {
  VALIDATION: 400,
  USERNAME_TAKEN: 409,
  EMAIL_TAKEN: 409,
  CONFLICT: 409,
  INVALID_CREDENTIALS: 401,
  UNAUTHENTICATED: 401,
  FORBIDDEN: 403,
  NOT_FOUND: 404,
  WEAK_PASSWORD: 400,
  RATE_LIMITED: 429,
  ADAPTER_FAILURE: 502,
  ROLLBACK_FAILED: 500,
};

export class AccountServiceError extends Error {
  readonly code: AccountServiceErrorCode;
  readonly status: number;

  constructor(
    code: AccountServiceErrorCode,
    message: string,
    options?: { cause?: unknown; status?: number }
  ) {
    super(message, options && 'cause' in options ? { cause: options.cause } : undefined);
    this.name = 'AccountServiceError';
    this.code = code;
    this.status = options?.status ?? STATUS_BY_CODE[code];
  }
}

// ---------------------------------------------------------------------------
// Adapter contracts
// ---------------------------------------------------------------------------

export interface HttpRequest {
  url: string;
  method: 'GET' | 'POST' | 'PATCH' | 'DELETE';
  headers: Record<string, string>;
  body?: string;
}

export interface HttpResponse {
  status: number;
  body: unknown;
}

export interface HttpAdapter {
  send(request: HttpRequest): Promise<HttpResponse>;
}

export interface CreatedIdentity {
  uid: string;
  idToken: string;
  email: string;
}

export interface SignedInIdentity {
  uid: string;
  idToken: string;
  refreshToken?: string;
  expiresInSeconds: number;
}

export interface IdentityAdapter {
  createAccount(input: {
    email: string;
    password: string;
    displayName: string;
  }): Promise<CreatedIdentity>;
  signInWithPassword(input: { email: string; password: string }): Promise<SignedInIdentity>;
  updatePassword(input: { idToken: string; newPassword: string }): Promise<void>;
  deleteAccount(input: { idToken: string }): Promise<void>;
}

/**
 * Result of claiming a username.
 * Implementations must treat the claim as one atomic operation: a reservation already
 * owned by a different uid must never be overwritten.
 */
export type UsernameReservation =
  | { ok: true; acquired: boolean }
  | { ok: false; ownerUid: string | null };

export type AccountProfilePatch = Partial<
  Pick<AccountProfile, 'username' | 'displayName' | 'role' | 'legacyOwner' | 'updatedAt'>
>;

export interface FirestoreAdapter {
  /** Atomic compare-and-set keyed by the canonical (lowercase) username. */
  reserveUsername(input: { username: string; uid: string; now: string }): Promise<UsernameReservation>;
  /** Releases a reservation only when it is owned by `uid`. Best effort. */
  releaseUsername(input: { username: string; uid: string }): Promise<void>;
  getUsernameOwner(username: string): Promise<string | null>;
  /** Must fail instead of overwriting an existing profile. */
  createProfile(profile: AccountProfile): Promise<void>;
  readProfile(uid: string): Promise<AccountProfile | null>;
  patchProfile(input: { uid: string; patch: AccountProfilePatch }): Promise<AccountProfile>;
}

export interface AccountServiceDeps {
  identity: IdentityAdapter;
  firestore: FirestoreAdapter;
  /**
   * Asynchronous ID-token verifier (server middleware / Admin SDK). It must return the uid
   * proven by the token, or null when the token is invalid, expired or revoked.
   */
  verifySession: SessionVerifier;
  policy?: Partial<AccountPolicy>;
  now?: () => Date;
}

/** Identity proven by the injected verifier. Never built from client-supplied fields. */
export interface VerifiedSession {
  uid: string;
}

export type SessionVerifier = (
  input: { idToken: string }
) => Promise<VerifiedSession | null>;

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

function isNonEmpty(value: unknown): value is string {
  return typeof value === 'string' && value.trim().length > 0;
}

function matchesPattern(pattern: RegExp, value: string): boolean {
  pattern.lastIndex = 0;
  const result = pattern.test(value);
  pattern.lastIndex = 0;
  return result;
}

async function callAdapter<T>(label: string, run: () => Promise<T>): Promise<T> {
  try {
    return await run();
  } catch (error) {
    if (error instanceof AccountServiceError) throw error;
    throw new AccountServiceError('ADAPTER_FAILURE', `${label} thất bại.`, { cause: error });
  }
}

function asRecord(value: unknown): Record<string, unknown> {
  return value && typeof value === 'object' ? (value as Record<string, unknown>) : {};
}

// ---------------------------------------------------------------------------
// Service
// ---------------------------------------------------------------------------

export class AccountService {
  private readonly identity: IdentityAdapter;
  private readonly firestore: FirestoreAdapter;
  private readonly verifySession: SessionVerifier;
  private readonly policy: AccountPolicy;
  private readonly clock: () => Date;

  constructor(deps: AccountServiceDeps) {
    if (!deps || !deps.identity || !deps.firestore) {
      throw new AccountServiceError('VALIDATION', 'Thiếu adapter xác thực hoặc Firestore.');
    }
    if (typeof deps.verifySession !== 'function') {
      throw new AccountServiceError('VALIDATION', 'Thiếu bộ xác minh phiên đăng nhập.');
    }
    this.identity = deps.identity;
    this.firestore = deps.firestore;
    this.verifySession = deps.verifySession;
    this.policy = { ...DEFAULT_ACCOUNT_POLICY, ...(deps.policy ?? {}) };
    if (!(this.policy.usernamePattern instanceof RegExp)) {
      throw new AccountServiceError('VALIDATION', 'Mẫu tên tài khoản không hợp lệ.');
    }
    this.clock = deps.now ?? (() => new Date());
  }

  /**
   * Admin-only. Creates the Auth account, then claims the username, then writes the profile.
   * The actor must be verified by `verifySession` and its stored profile must say `admin`.
   * The new profile is always `role: 'user'` with `legacyOwner: false`; promotion is a
   * separate admin action.
   */
  async createAccount(actor: AccountSession, input: CreateAccountInput): Promise<AccountProfile> {
    // Authorization runs before any adapter call: no Auth account exists before this gate.
    await this.requireAdmin(actor);
    if (!input || typeof input !== 'object') {
      throw new AccountServiceError('VALIDATION', 'Thiếu thông tin tạo tài khoản.');
    }

    const username = this.normalizeUsername(input.username);
    const email = this.normalizeEmail(input.email);
    const password = this.validatePassword(input.password, username);
    const displayName = this.normalizeDisplayName(input.displayName, username);
    const now = this.clock().toISOString();

    let created: CreatedIdentity | null = null;
    let reserved = false;

    try {
      const identity = await callAdapter('identity.createAccount', () =>
        this.identity.createAccount({ email, password, displayName })
      );
      if (!identity || !isNonEmpty(identity.uid) || !isNonEmpty(identity.idToken)) {
        throw new AccountServiceError('ADAPTER_FAILURE', 'Dịch vụ xác thực trả về tài khoản không hợp lệ.');
      }
      created = identity;

      const reservation = await callAdapter('firestore.reserveUsername', () =>
        this.firestore.reserveUsername({ username, uid: identity.uid, now })
      );
      if (!reservation.ok) {
        throw new AccountServiceError('USERNAME_TAKEN', 'Tên tài khoản đã được sử dụng.');
      }
      reserved = true;

      const profile: AccountProfile = {
        uid: identity.uid,
        username,
        email,
        displayName,
        role: 'user',
        legacyOwner: false,
        createdAt: now,
        updatedAt: now,
      };

      await callAdapter('firestore.createProfile', () => this.firestore.createProfile(profile));
      return profile;
    } catch (error) {
      if (!created) throw error;

      let rollbackFailure: unknown = null;
      if (reserved) {
        try {
          await this.firestore.releaseUsername({ username, uid: created.uid });
        } catch (cleanupError) {
          rollbackFailure = cleanupError;
        }
      }
      try {
        await this.identity.deleteAccount({ idToken: created.idToken });
      } catch (cleanupError) {
        rollbackFailure = rollbackFailure ?? cleanupError;
      }

      if (rollbackFailure) {
        throw new AccountServiceError(
          'ROLLBACK_FAILED',
          'Không thể hoàn tác tài khoản vừa tạo. Cần dọn thủ công.',
          { cause: rollbackFailure }
        );
      }
      throw error;
    }
  }

  /**
   * Resolves the username reservation to a uid, then authenticates with the email stored
   * on that profile. Errors stay generic to avoid account enumeration.
   */
  async login(input: LoginInput): Promise<AccountSession> {
    if (!input || typeof input !== 'object') {
      throw new AccountServiceError('VALIDATION', 'Thiếu thông tin đăng nhập.');
    }
    if (!isNonEmpty(input.username) || !isNonEmpty(input.password)) {
      throw new AccountServiceError('VALIDATION', 'Vui lòng nhập đầy đủ tài khoản và mật khẩu.');
    }

    const rawUsername = input.username.trim();
    const password = input.password;
    let auth: SignedInIdentity;
    let profile: AccountProfile | null;

    if (rawUsername.includes('@')) {
      let email: string;
      try {
        email = this.normalizeEmail(rawUsername);
      } catch {
        // Login always fails with the same message, including malformed identifiers.
        throw new AccountServiceError(
          'INVALID_CREDENTIALS',
          'Tên tài khoản hoặc mật khẩu không chính xác.'
        );
      }
      auth = await this.signIn(email, password);
      profile = await this.readProfileOrNull(auth.uid);
      if (!profile) {
        throw new AccountServiceError('INVALID_CREDENTIALS', 'Tên tài khoản hoặc mật khẩu không chính xác.');
      }
    } else {
      const username = this.lookupUsername(rawUsername);
      if (!username) {
        throw new AccountServiceError('INVALID_CREDENTIALS', 'Tên tài khoản hoặc mật khẩu không chính xác.');
      }
      const ownerUid = await callAdapter('firestore.getUsernameOwner', () =>
        this.firestore.getUsernameOwner(username)
      );
      if (!ownerUid) {
        throw new AccountServiceError('INVALID_CREDENTIALS', 'Tên tài khoản hoặc mật khẩu không chính xác.');
      }
      profile = await this.readProfileOrNull(ownerUid);
      if (!profile || profile.username !== username) {
        throw new AccountServiceError('INVALID_CREDENTIALS', 'Tên tài khoản hoặc mật khẩu không chính xác.');
      }
      auth = await this.signIn(profile.email, password);
    }

    if (auth.uid !== profile.uid) {
      throw new AccountServiceError('ADAPTER_FAILURE', 'Danh tính trả về không khớp hồ sơ.');
    }

    return {
      uid: profile.uid,
      username: profile.username,
      email: profile.email,
      role: profile.role,
      idToken: auth.idToken,
      refreshToken: auth.refreshToken,
      expiresAt: this.expiresAt(auth.expiresInSeconds),
    };
  }

  async readOwnProfile(session: AccountSession): Promise<AccountProfile> {
    return this.requireActor(session);
  }

  /** Per-UID ownership: only the owner or an admin can read a profile. */
  async readProfile(session: AccountSession, targetUid: string): Promise<AccountProfile> {
    const current = await this.requireActor(session);
    const uid = typeof targetUid === 'string' ? targetUid.trim() : '';
    if (!uid) {
      throw new AccountServiceError('VALIDATION', 'Thiếu uid cần đọc.');
    }
    if (uid !== current.uid && current.role !== 'admin') {
      throw new AccountServiceError('FORBIDDEN', 'Không có quyền đọc hồ sơ của tài khoản khác.');
    }
    return this.loadProfile(uid);
  }

  /**
   * Renames the account without touching the Auth identity: uid and email stay the same,
   * and every uid-keyed record keeps its owner. The current password is re-authenticated
   * against the stored email and its uid must match the actor before anything is written.
   * The new username is claimed first; the old one is released only after the profile
   * write succeeds.
   */
  async changeUsername(session: AccountSession, input: ChangeUsernameInput): Promise<AccountProfile> {
    const profile = await this.requireActor(session);
    if (!input || typeof input !== 'object') {
      throw new AccountServiceError('VALIDATION', 'Thiếu tên tài khoản mới.');
    }
    if (!isNonEmpty(input.currentPassword)) {
      throw new AccountServiceError('VALIDATION', 'Vui lòng nhập mật khẩu hiện tại.');
    }

    const nextUsername = this.normalizeUsername(input.newUsername);

    // Re-authenticate before the first write: holding a session token is not enough to
    // rename an account, and the signed-in uid must be the profile owner.
    const reauth = await callAdapter('identity.signInWithPassword', () =>
      this.identity.signInWithPassword({ email: profile.email, password: input.currentPassword })
    );
    if (!reauth || reauth.uid !== profile.uid || !isNonEmpty(reauth.idToken)) {
      throw new AccountServiceError('INVALID_CREDENTIALS', 'Mật khẩu hiện tại không chính xác.');
    }

    if (nextUsername === profile.username) return profile;

    const now = this.clock().toISOString();
    const reservation = await callAdapter('firestore.reserveUsername', () =>
      this.firestore.reserveUsername({ username: nextUsername, uid: profile.uid, now })
    );
    if (!reservation.ok) {
      throw new AccountServiceError('USERNAME_TAKEN', 'Tên tài khoản đã được sử dụng.');
    }

    let updated: AccountProfile;
    try {
      updated = await callAdapter('firestore.patchProfile', () =>
        this.firestore.patchProfile({
          uid: profile.uid,
          patch: { username: nextUsername, updatedAt: now },
        })
      );
    } catch (error) {
      if (reservation.acquired) {
        try {
          await this.firestore.releaseUsername({ username: nextUsername, uid: profile.uid });
        } catch (cleanupError) {
          throw new AccountServiceError(
            'ROLLBACK_FAILED',
            'Không thể hoàn tác tên tài khoản mới. Cần dọn thủ công.',
            { cause: cleanupError }
          );
        }
      }
      throw error;
    }

    try {
      await this.firestore.releaseUsername({ username: profile.username, uid: profile.uid });
    } catch {
      // The profile is already renamed. A stale old reservation still points at this
      // uid, so it cannot be hijacked; it is left for a later cleanup.
    }

    return updated;
  }

  /** Re-authenticates with the current password before setting a new one. */
  async changePassword(
    session: AccountSession,
    input: ChangePasswordInput
  ): Promise<{ changed: true; uid: string }> {
    const profile = await this.requireActor(session);
    if (!input || typeof input !== 'object') {
      throw new AccountServiceError('VALIDATION', 'Thiếu thông tin đổi mật khẩu.');
    }
    if (!isNonEmpty(input.currentPassword)) {
      throw new AccountServiceError('VALIDATION', 'Vui lòng nhập mật khẩu hiện tại.');
    }

    const nextPassword = this.validatePassword(input.newPassword, profile.username);
    if (nextPassword === input.currentPassword) {
      throw new AccountServiceError('VALIDATION', 'Mật khẩu mới phải khác mật khẩu hiện tại.');
    }

    const reauth = await callAdapter('identity.signInWithPassword', () =>
      this.identity.signInWithPassword({ email: profile.email, password: input.currentPassword })
    );
    if (!reauth || reauth.uid !== profile.uid || !isNonEmpty(reauth.idToken)) {
      throw new AccountServiceError('INVALID_CREDENTIALS', 'Mật khẩu hiện tại không chính xác.');
    }

    await callAdapter('identity.updatePassword', () =>
      this.identity.updatePassword({ idToken: reauth.idToken, newPassword: nextPassword })
    );
    return { changed: true, uid: profile.uid };
  }

  /** Admin-only. Self-demotion is refused to avoid locking the last admin out. */
  async setRole(
    session: AccountSession,
    targetUid: string,
    role: AccountRole
  ): Promise<AccountProfile> {
    const current = await this.requireAdmin(session);
    const uid = typeof targetUid === 'string' ? targetUid.trim() : '';
    if (!uid) {
      throw new AccountServiceError('VALIDATION', 'Thiếu uid cần cập nhật.');
    }
    if (role !== 'admin' && role !== 'user') {
      throw new AccountServiceError('VALIDATION', 'Vai trò không hợp lệ.');
    }
    if (uid === current.uid && role !== 'admin') {
      throw new AccountServiceError('FORBIDDEN', 'Không thể tự hạ quyền quản trị của chính mình.');
    }

    const profile = await this.loadProfile(uid);
    if (profile.role === role) return profile;

    return callAdapter('firestore.patchProfile', () =>
      this.firestore.patchProfile({
        uid,
        patch: { role, updatedAt: this.clock().toISOString() },
      })
    );
  }

  /** Admin-only. Toggles the legacy-data ownership flag; no data is migrated here. */
  async setLegacyOwner(
    session: AccountSession,
    targetUid: string,
    enabled: boolean
  ): Promise<AccountProfile> {
    await this.requireAdmin(session);
    const uid = typeof targetUid === 'string' ? targetUid.trim() : '';
    if (!uid) {
      throw new AccountServiceError('VALIDATION', 'Thiếu uid cần cập nhật.');
    }
    if (typeof enabled !== 'boolean') {
      throw new AccountServiceError('VALIDATION', 'Giá trị legacyOwner không hợp lệ.');
    }

    const profile = await this.loadProfile(uid);
    if (profile.legacyOwner === enabled) return profile;

    return callAdapter('firestore.patchProfile', () =>
      this.firestore.patchProfile({
        uid,
        patch: { legacyOwner: enabled, updatedAt: this.clock().toISOString() },
      })
    );
  }

  // -------------------------------------------------------------------------
  // Internals
  // -------------------------------------------------------------------------

  private async signIn(email: string, password: string): Promise<SignedInIdentity> {
    const auth = await callAdapter('identity.signInWithPassword', () =>
      this.identity.signInWithPassword({ email, password })
    );
    if (!auth || !isNonEmpty(auth.uid) || !isNonEmpty(auth.idToken)) {
      throw new AccountServiceError('ADAPTER_FAILURE', 'Dịch vụ xác thực trả về phiên không hợp lệ.');
    }
    return auth;
  }

  private async readProfileOrNull(uid: string): Promise<AccountProfile | null> {
    const profile = await callAdapter('firestore.readProfile', () => this.firestore.readProfile(uid));
    if (!profile) return null;
    if (profile.uid !== uid) {
      throw new AccountServiceError('ADAPTER_FAILURE', 'Hồ sơ trả về không khớp uid.');
    }
    return profile;
  }

  private async loadProfile(uid: string): Promise<AccountProfile> {
    const profile = await this.readProfileOrNull(uid);
    if (!profile) {
      throw new AccountServiceError('NOT_FOUND', 'Không tìm thấy hồ sơ tài khoản.');
    }
    return profile;
  }

  /**
   * Verifies the session through the injected verifier and returns the stored profile.
   * Nothing supplied by the client (role included) is trusted beyond the token itself.
   */
  private async requireActor(session: AccountSession): Promise<AccountProfile> {
    const uid = await this.verifiedUid(session);
    const profile = await this.readProfileOrNull(uid);
    if (!profile) {
      throw new AccountServiceError('UNAUTHENTICATED', 'Tài khoản không còn tồn tại.');
    }
    return profile;
  }

  private async requireAdmin(session: AccountSession): Promise<AccountProfile> {
    const actor = await this.requireActor(session);
    if (actor.role !== 'admin') {
      throw new AccountServiceError('FORBIDDEN', 'Chỉ tài khoản quản trị được phép.');
    }
    return actor;
  }

  private async verifiedUid(session: AccountSession): Promise<string> {
    if (
      !session ||
      typeof session !== 'object' ||
      !isNonEmpty(session.uid) ||
      !isNonEmpty(session.idToken)
    ) {
      throw new AccountServiceError('UNAUTHENTICATED', 'Cần đăng nhập để thực hiện thao tác này.');
    }
    const expiresAt = Date.parse(session.expiresAt);
    if (!Number.isFinite(expiresAt) || expiresAt <= this.clock().getTime()) {
      throw new AccountServiceError('UNAUTHENTICATED', 'Phiên đăng nhập đã hết hạn.');
    }

    const verified = await callAdapter('verifySession', () =>
      this.verifySession({ idToken: session.idToken })
    );
    if (!verified || !isNonEmpty(verified.uid)) {
      throw new AccountServiceError('UNAUTHENTICATED', 'Phiên đăng nhập không hợp lệ.');
    }
    if (verified.uid !== session.uid) {
      throw new AccountServiceError('UNAUTHENTICATED', 'Phiên đăng nhập không khớp danh tính.');
    }
    return verified.uid;
  }

  private expiresAt(expiresInSeconds: number): string {
    const seconds =
      Number.isFinite(expiresInSeconds) && expiresInSeconds > 0 ? expiresInSeconds : 3600;
    return new Date(this.clock().getTime() + seconds * 1000).toISOString();
  }

  private normalizeUsername(raw: unknown): string {
    if (typeof raw !== 'string') {
      throw new AccountServiceError('VALIDATION', 'Tên tài khoản không hợp lệ.');
    }
    const username = raw.trim().toLowerCase();
    const { usernameMinLength, usernameMaxLength, usernamePattern } = this.policy;
    if (
      username.length < usernameMinLength ||
      username.length > usernameMaxLength ||
      !matchesPattern(usernamePattern, username)
    ) {
      throw new AccountServiceError(
        'VALIDATION',
        `Tên tài khoản phải dài ${usernameMinLength}-${usernameMaxLength} ký tự, chỉ gồm chữ thường, số và dấu gạch dưới.`
      );
    }
    return username;
  }

  private lookupUsername(raw: string): string | null {
    const username = raw.trim().toLowerCase();
    const { usernameMinLength, usernameMaxLength, usernamePattern } = this.policy;
    if (
      username.length < usernameMinLength ||
      username.length > usernameMaxLength ||
      !matchesPattern(usernamePattern, username)
    ) {
      return null;
    }
    return username;
  }

  private normalizeEmail(raw: unknown): string {
    if (typeof raw !== 'string') {
      throw new AccountServiceError('VALIDATION', 'Email không hợp lệ.');
    }
    const email = raw.trim().toLowerCase();
    if (email.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      throw new AccountServiceError('VALIDATION', 'Email không hợp lệ.');
    }
    return email;
  }

  private normalizeDisplayName(raw: unknown, username: string): string {
    if (raw === undefined || raw === null || raw === '') return username;
    if (typeof raw !== 'string') {
      throw new AccountServiceError('VALIDATION', 'Tên hiển thị không hợp lệ.');
    }
    const displayName = raw.trim();
    if (displayName.length > 80) {
      throw new AccountServiceError('VALIDATION', 'Tên hiển thị tối đa 80 ký tự.');
    }
    return displayName || username;
  }

  private validatePassword(raw: unknown, username: string): string {
    if (typeof raw !== 'string') {
      throw new AccountServiceError('WEAK_PASSWORD', 'Mật khẩu không hợp lệ.');
    }
    if (!raw.length) {
      throw new AccountServiceError(
        'WEAK_PASSWORD',
        'Mật khẩu không được để trống.'
      );
    }
    return raw;
  }
}

// ---------------------------------------------------------------------------
// REST transport
// ---------------------------------------------------------------------------

/** Thin fetch wrapper. The fetch implementation is injected, never called at import. */
export function createFetchHttpAdapter(fetchImpl?: typeof fetch): HttpAdapter {
  return {
    async send(request: HttpRequest): Promise<HttpResponse> {
      const impl = fetchImpl ?? globalThis.fetch;
      if (typeof impl !== 'function') {
        throw new AccountServiceError('ADAPTER_FAILURE', 'Không có HTTP client khả dụng.');
      }
      const response = await impl(request.url, {
        method: request.method,
        headers: request.headers,
        body: request.body,
      });
      const text = await response.text();
      let body: unknown = null;
      if (text) {
        try {
          body = JSON.parse(text);
        } catch {
          body = text;
        }
      }
      return { status: response.status, body };
    },
  };
}

function readString(source: Record<string, unknown>, key: string): string {
  const value = source[key];
  return typeof value === 'string' ? value : '';
}

function identityFailure(response: HttpResponse): AccountServiceError {
  const message = readString(asRecord(asRecord(response.body).error), 'message');
  const key = message.split(/[\s:]/)[0].toUpperCase();
  switch (key) {
    case 'EMAIL_EXISTS':
      return new AccountServiceError('EMAIL_TAKEN', 'Email đã được sử dụng.');
    case 'EMAIL_NOT_FOUND':
    case 'INVALID_PASSWORD':
    case 'INVALID_LOGIN_CREDENTIALS':
    case 'INVALID_EMAIL':
    case 'USER_DISABLED':
    case 'USER_NOT_FOUND':
      return new AccountServiceError(
        'INVALID_CREDENTIALS',
        'Tên tài khoản hoặc mật khẩu không chính xác.'
      );
    case 'WEAK_PASSWORD':
      return new AccountServiceError('WEAK_PASSWORD', 'Mật khẩu không đáp ứng yêu cầu.');
    case 'MISSING_PASSWORD':
      return new AccountServiceError('VALIDATION', 'Thiếu mật khẩu.');
    case 'TOO_MANY_ATTEMPTS_TRY_LATER':
    case 'QUOTA_EXCEEDED':
      return new AccountServiceError(
        'RATE_LIMITED',
        'Quá nhiều lần thử. Vui lòng thử lại sau.'
      );
    default:
      return new AccountServiceError(
        'ADAPTER_FAILURE',
        `Dịch vụ xác thực lỗi (HTTP ${response.status}).`
      );
  }
}

export interface IdentityToolkitAdapterConfig {
  /** Web API key, injected by the caller. */
  apiKey: string;
  http?: HttpAdapter;
  baseUrl?: string;
}

export function createIdentityToolkitAdapter(
  config: IdentityToolkitAdapterConfig
): IdentityAdapter {
  if (!config || !isNonEmpty(config.apiKey)) {
    throw new AccountServiceError('VALIDATION', 'Thiếu API key Firebase.');
  }
  const apiKey = config.apiKey.trim();
  const http = config.http ?? createFetchHttpAdapter();
  const baseUrl = (config.baseUrl ?? 'https://identitytoolkit.googleapis.com/v1').replace(
    /\/+$/,
    ''
  );

  async function post(path: string, payload: Record<string, unknown>): Promise<Record<string, unknown>> {
    const response = await http.send({
      url: `${baseUrl}${path}?key=${encodeURIComponent(apiKey)}`,
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });
    if (response.status < 200 || response.status >= 300) {
      throw identityFailure(response);
    }
    return asRecord(response.body);
  }

  return {
    async createAccount({ email, password, displayName }): Promise<CreatedIdentity> {
      const body = await post('/accounts:signUp', {
        email,
        password,
        displayName,
        returnSecureToken: true,
      });
      const uid = readString(body, 'localId');
      const idToken = readString(body, 'idToken');
      if (!uid || !idToken) {
        throw new AccountServiceError('ADAPTER_FAILURE', 'Không tạo được tài khoản xác thực.');
      }
      return { uid, idToken, email: readString(body, 'email') || email };
    },

    async signInWithPassword({ email, password }): Promise<SignedInIdentity> {
      const body = await post('/accounts:signInWithPassword', {
        email,
        password,
        returnSecureToken: true,
      });
      const uid = readString(body, 'localId');
      const idToken = readString(body, 'idToken');
      if (!uid || !idToken) {
        throw new AccountServiceError('ADAPTER_FAILURE', 'Phản hồi đăng nhập không hợp lệ.');
      }
      const expiresInSeconds = Number(body.expiresIn);
      return {
        uid,
        idToken,
        refreshToken: readString(body, 'refreshToken') || undefined,
        expiresInSeconds: Number.isFinite(expiresInSeconds) ? expiresInSeconds : 3600,
      };
    },

    async updatePassword({ idToken, newPassword }): Promise<void> {
      await post('/accounts:update', {
        idToken,
        password: newPassword,
        returnSecureToken: true,
      });
    },

    async deleteAccount({ idToken }): Promise<void> {
      await post('/accounts:delete', { idToken });
    },
  };
}

// ---------------------------------------------------------------------------
// Firestore REST adapter
// ---------------------------------------------------------------------------

export interface FirestoreRestAdapterConfig {
  projectId: string;
  /** OAuth access token, or a provider resolved per request. Never put one in source. */
  accessToken: string | (() => string | Promise<string>);
  http?: HttpAdapter;
  databaseId?: string;
  profilesCollection?: string;
  usernamesCollection?: string;
}

const FIRESTORE_HOST = 'https://firestore.googleapis.com/v1';

function toFirestoreValue(key: string, value: string | boolean): Record<string, unknown> {
  if (key === 'createdAt' || key === 'updatedAt') return { timestampValue: value };
  if (typeof value === 'boolean') return { booleanValue: value };
  return { stringValue: value };
}

function readField(fields: unknown, key: string): unknown {
  const field = asRecord(asRecord(fields)[key]);
  if ('stringValue' in field) return field.stringValue;
  if ('booleanValue' in field) return field.booleanValue;
  if ('integerValue' in field) return Number(field.integerValue);
  if ('doubleValue' in field) return Number(field.doubleValue);
  if ('timestampValue' in field) return field.timestampValue;
  if ('nullValue' in field) return null;
  return undefined;
}

function parseProfile(uid: string, fields: unknown): AccountProfile {
  const username = String(readField(fields, 'username') ?? '').trim().toLowerCase();
  const email = String(readField(fields, 'email') ?? '').trim().toLowerCase();
  const createdAt = readField(fields, 'createdAt');
  const updatedAt = readField(fields, 'updatedAt');
  const documentUid = String(readField(fields, 'uid') ?? '');
  if (!username || !email || typeof createdAt !== 'string' || typeof updatedAt !== 'string') {
    throw new AccountServiceError('ADAPTER_FAILURE', 'Hồ sơ tài khoản thiếu trường bắt buộc.');
  }
  if (documentUid && documentUid !== uid) {
    throw new AccountServiceError('ADAPTER_FAILURE', 'Hồ sơ tài khoản không khớp uid.');
  }
  return {
    uid,
    username,
    email,
    displayName: String(readField(fields, 'displayName') ?? username),
    role: readField(fields, 'role') === 'admin' ? 'admin' : 'user',
    legacyOwner: readField(fields, 'legacyOwner') === true,
    createdAt,
    updatedAt,
  };
}

function firestoreFailure(response: HttpResponse): AccountServiceError {
  if (response.status === 401) {
    return new AccountServiceError('UNAUTHENTICATED', 'Firestore từ chối access token.');
  }
  if (response.status === 403) {
    return new AccountServiceError('FORBIDDEN', 'Không có quyền truy cập Firestore.');
  }
  if (response.status === 404) {
    return new AccountServiceError('NOT_FOUND', 'Không tìm thấy dữ liệu Firestore.');
  }
  if (response.status === 429) {
    return new AccountServiceError('RATE_LIMITED', 'Firestore giới hạn tần suất.');
  }
  return new AccountServiceError(
    'ADAPTER_FAILURE',
    `Firestore lỗi (HTTP ${response.status}).`
  );
}

function isPreconditionFailure(response: HttpResponse): boolean {
  if (response.status !== 400 && response.status !== 409 && response.status !== 412) {
    return false;
  }
  const message = JSON.stringify(response.body ?? '');
  return /FAILED_PRECONDITION|ALREADY_EXISTS|ABORTED|precondition/i.test(message);
}

function isSuccess(response: HttpResponse): boolean {
  return response.status >= 200 && response.status < 300;
}

export function createFirestoreRestAdapter(config: FirestoreRestAdapterConfig): FirestoreAdapter {
  if (!config || !isNonEmpty(config.projectId)) {
    throw new AccountServiceError('VALIDATION', 'Thiếu projectId Firestore.');
  }
  const projectId = config.projectId.trim();
  const databaseId = isNonEmpty(config.databaseId) ? config.databaseId.trim() : '(default)';
  const profilesCollection = isNonEmpty(config.profilesCollection)
    ? config.profilesCollection.trim()
    : 'accountProfiles';
  const usernamesCollection = isNonEmpty(config.usernamesCollection)
    ? config.usernamesCollection.trim()
    : 'usernameReservations';
  const http = config.http ?? createFetchHttpAdapter();
  const accessToken = config.accessToken;

  if (typeof accessToken !== 'string' && typeof accessToken !== 'function') {
    throw new AccountServiceError('VALIDATION', 'Thiếu access token Firestore.');
  }
  if (typeof accessToken === 'string' && !isNonEmpty(accessToken)) {
    throw new AccountServiceError('VALIDATION', 'Access token Firestore rỗng.');
  }

  const documentsPath = `projects/${projectId}/databases/${databaseId}/documents`;
  const requestBase = `${FIRESTORE_HOST}/${documentsPath}`;

  function documentPath(collection: string, id: string): string {
    return `${documentsPath}/${collection}/${id}`;
  }

  function documentUrl(collection: string, id: string): string {
    return `${requestBase}/${encodeURIComponent(collection)}/${encodeURIComponent(id)}`;
  }

  async function authHeaders(): Promise<Record<string, string>> {
    const token = typeof accessToken === 'string' ? accessToken : await accessToken();
    if (!isNonEmpty(token)) {
      throw new AccountServiceError('UNAUTHENTICATED', 'Access token Firestore rỗng.');
    }
    return {
      Authorization: `Bearer ${token}`,
      'Content-Type': 'application/json',
    };
  }

  async function readDoc(
    collection: string,
    id: string
  ): Promise<{ fields: unknown; updateTime?: string } | null> {
    const response = await http.send({
      url: documentUrl(collection, id),
      method: 'GET',
      headers: await authHeaders(),
    });
    if (response.status === 404) return null;
    if (!isSuccess(response)) throw firestoreFailure(response);
    const body = asRecord(response.body);
    return {
      fields: body.fields,
      updateTime: typeof body.updateTime === 'string' ? body.updateTime : undefined,
    };
  }

  async function commit(writes: unknown[]): Promise<HttpResponse> {
    return http.send({
      url: `${requestBase}:commit`,
      method: 'POST',
      headers: await authHeaders(),
      body: JSON.stringify({ writes }),
    });
  }

  async function readProfileDoc(uid: string): Promise<AccountProfile | null> {
    const document = await readDoc(profilesCollection, uid);
    if (!document) return null;
    return parseProfile(uid, document.fields);
  }

  return {
    async reserveUsername({ username, uid, now }): Promise<UsernameReservation> {
      const path = documentPath(usernamesCollection, username);
      const response = await commit([
        {
          update: {
            name: path,
            fields: {
              uid: { stringValue: uid },
              createdAt: { timestampValue: now },
            },
          },
          // The whole claim is one write: the server rejects it if the document exists,
          // so two concurrent callers cannot both win.
          currentDocument: { exists: false },
        },
      ]);

      if (isSuccess(response)) return { ok: true, acquired: true };

      if (isPreconditionFailure(response)) {
        const existing = await readDoc(usernamesCollection, username);
        if (!existing) {
          throw new AccountServiceError('ADAPTER_FAILURE', 'Không đọc được username đã tồn tại.');
        }
        const owner = readField(existing.fields, 'uid');
        if (owner === uid) return { ok: true, acquired: false };
        return { ok: false, ownerUid: typeof owner === 'string' ? owner : null };
      }

      throw firestoreFailure(response);
    },

    async releaseUsername({ username, uid }): Promise<void> {
      const existing = await readDoc(usernamesCollection, username);
      if (!existing) return;
      if (readField(existing.fields, 'uid') !== uid) return;

      const write: Record<string, unknown> = {
        delete: documentPath(usernamesCollection, username),
      };
      if (existing.updateTime) {
        write.currentDocument = { updateTime: existing.updateTime };
      }

      const response = await commit([write]);
      if (isSuccess(response) || response.status === 404) return;
      if (isPreconditionFailure(response)) return;
      throw firestoreFailure(response);
    },

    async getUsernameOwner(username: string): Promise<string | null> {
      const existing = await readDoc(usernamesCollection, username);
      if (!existing) return null;
      const owner = readField(existing.fields, 'uid');
      return typeof owner === 'string' ? owner : null;
    },

    async createProfile(profile: AccountProfile): Promise<void> {
      const response = await commit([
        {
          update: {
            name: documentPath(profilesCollection, profile.uid),
            fields: {
              uid: { stringValue: profile.uid },
              username: { stringValue: profile.username },
              email: { stringValue: profile.email },
              displayName: { stringValue: profile.displayName },
              role: { stringValue: profile.role },
              legacyOwner: { booleanValue: profile.legacyOwner },
              createdAt: { timestampValue: profile.createdAt },
              updatedAt: { timestampValue: profile.updatedAt },
            },
          },
          currentDocument: { exists: false },
        },
      ]);
      if (isSuccess(response)) return;
      if (isPreconditionFailure(response)) {
        throw new AccountServiceError('CONFLICT', 'Hồ sơ tài khoản đã tồn tại.');
      }
      throw firestoreFailure(response);
    },

    readProfile(uid: string): Promise<AccountProfile | null> {
      return readProfileDoc(uid);
    },

    async patchProfile({ uid, patch }): Promise<AccountProfile> {
      const entries = Object.entries(patch).filter(([, value]) => value !== undefined) as Array<
        [string, string | boolean]
      >;
      if (entries.length === 0) {
        const existing = await readProfileDoc(uid);
        if (!existing) {
          throw new AccountServiceError('NOT_FOUND', 'Không tìm thấy hồ sơ tài khoản.');
        }
        return existing;
      }

      const params = new URLSearchParams();
      const fields: Record<string, unknown> = {};
      for (const [key, value] of entries) {
        params.append('updateMask.fieldPaths', key);
        fields[key] = toFirestoreValue(key, value);
      }
      params.append('currentDocument.exists', 'true');

      const response = await http.send({
        url: `${documentUrl(profilesCollection, uid)}?${params.toString()}`,
        method: 'PATCH',
        headers: await authHeaders(),
        body: JSON.stringify({ fields }),
      });

      if (isSuccess(response)) {
        return parseProfile(uid, asRecord(response.body).fields);
      }
      if (response.status === 404) {
        throw new AccountServiceError('NOT_FOUND', 'Không tìm thấy hồ sơ tài khoản.');
      }
      if (isPreconditionFailure(response)) {
        throw new AccountServiceError('CONFLICT', 'Hồ sơ tài khoản đã thay đổi.');
      }
      throw firestoreFailure(response);
    },
  };
}
