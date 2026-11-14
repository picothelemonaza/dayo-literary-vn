import { randomUUID } from 'node:crypto';
import { describe, it } from 'node:test';
import assert from 'node:assert';
import {
  AccountService,
  AccountServiceError,
  createFirestoreRestAdapter,
  createIdentityToolkitAdapter,
  type AccountProfile,
  type AccountProfilePatch,
  type AccountPolicy,
  type AccountServiceDeps,
  type AccountServiceErrorCode,
  type AccountSession,
  type ChangeUsernameInput,
  type FirestoreAdapter,
  type HttpAdapter,
  type HttpRequest,
  type HttpResponse,
  type IdentityAdapter,
  type UsernameReservation,
  type VerifiedSession,
} from './accountService.ts';

const FIXED_NOW = new Date('2026-01-01T00:00:00.000Z');
const ROOT_ADMIN = 'root_admin';

/** Fake credentials are generated per run so no password literal exists in the repo. */
function freshPassword(): string {
  return `fake-${randomUUID()}`;
}

function expectCode(code: AccountServiceErrorCode) {
  return (error: unknown): boolean => {
    assert.ok(error instanceof AccountServiceError, `expected AccountServiceError, got ${String(error)}`);
    assert.equal(error.code, code);
    return true;
  };
}

// ---------------------------------------------------------------------------
// In-memory fakes
// ---------------------------------------------------------------------------

class FakeIdentityAdapter implements IdentityAdapter {
  readonly accounts = new Map<
    string,
    { uid: string; email: string; password: string; displayName: string }
  >();
  readonly passwordUpdates: Array<{ idToken: string; newPassword: string }> = [];
  createCount = 0;
  signInCount = 0;
  deleteCount = 0;
  failNextDelete = false;
  private sequence = 0;

  async createAccount(input: {
    email: string;
    password: string;
    displayName: string;
  }): Promise<{ uid: string; idToken: string; email: string }> {
    this.createCount += 1;
    const email = input.email.toLowerCase();
    if ([...this.accounts.values()].some((account) => account.email === email)) {
      throw new AccountServiceError('EMAIL_TAKEN', 'Email đã được sử dụng.');
    }
    const uid = `uid_${++this.sequence}`;
    this.accounts.set(uid, {
      uid,
      email,
      password: input.password,
      displayName: input.displayName,
    });
    return { uid, idToken: `token_${uid}`, email };
  }

  async signInWithPassword(input: {
    email: string;
    password: string;
  }): Promise<{ uid: string; idToken: string; refreshToken: string; expiresInSeconds: number }> {
    this.signInCount += 1;
    const account = [...this.accounts.values()].find(
      (candidate) => candidate.email === input.email.toLowerCase()
    );
    if (!account || account.password !== input.password) {
      throw new AccountServiceError('INVALID_CREDENTIALS', 'Sai thông tin đăng nhập.');
    }
    return {
      uid: account.uid,
      idToken: `token_${account.uid}`,
      refreshToken: `refresh_${account.uid}`,
      expiresInSeconds: 3600,
    };
  }

  async updatePassword(input: { idToken: string; newPassword: string }): Promise<void> {
    const account = this.accountForToken(input.idToken);
    if (!account) throw new AccountServiceError('UNAUTHENTICATED', 'Token không hợp lệ.');
    account.password = input.newPassword;
    this.passwordUpdates.push({ idToken: input.idToken, newPassword: input.newPassword });
  }

  async deleteAccount(input: { idToken: string }): Promise<void> {
    this.deleteCount += 1;
    if (this.failNextDelete) {
      this.failNextDelete = false;
      throw new Error('delete failed');
    }
    const account = this.accountForToken(input.idToken);
    if (account) this.accounts.delete(account.uid);
  }

  private accountForToken(idToken: string) {
    const uid = idToken.startsWith('token_') ? idToken.slice('token_'.length) : '';
    return this.accounts.get(uid);
  }
}

class FakeFirestoreAdapter implements FirestoreAdapter {
  readonly reservations = new Map<string, string>();
  readonly profiles = new Map<string, AccountProfile>();
  reserveCalls = 0;
  getOwnerCalls = 0;
  patchCalls = 0;
  failNextProfileCreate = false;
  failNextProfilePatch = false;

  async reserveUsername(input: {
    username: string;
    uid: string;
    now: string;
  }): Promise<UsernameReservation> {
    this.reserveCalls += 1;
    // Synchronous check-and-set models one transaction: the event loop cannot interleave
    // between the read and the write.
    const owner = this.reservations.get(input.username);
    if (owner && owner !== input.uid) return { ok: false, ownerUid: owner };
    this.reservations.set(input.username, input.uid);
    return { ok: true, acquired: owner !== input.uid };
  }

  async releaseUsername(input: { username: string; uid: string }): Promise<void> {
    if (this.reservations.get(input.username) === input.uid) {
      this.reservations.delete(input.username);
    }
  }

  async getUsernameOwner(username: string): Promise<string | null> {
    this.getOwnerCalls += 1;
    return this.reservations.get(username) ?? null;
  }

  async createProfile(profile: AccountProfile): Promise<void> {
    if (this.failNextProfileCreate) {
      this.failNextProfileCreate = false;
      throw new Error('profile create failed');
    }
    if (this.profiles.has(profile.uid)) {
      throw new AccountServiceError('CONFLICT', 'Hồ sơ đã tồn tại.');
    }
    this.profiles.set(profile.uid, { ...profile });
  }

  async readProfile(uid: string): Promise<AccountProfile | null> {
    const profile = this.profiles.get(uid);
    return profile ? { ...profile } : null;
  }

  async patchProfile(input: {
    uid: string;
    patch: AccountProfilePatch;
  }): Promise<AccountProfile> {
    this.patchCalls += 1;
    if (this.failNextProfilePatch) {
      this.failNextProfilePatch = false;
      throw new Error('profile patch failed');
    }
    const current = this.profiles.get(input.uid);
    if (!current) throw new AccountServiceError('NOT_FOUND', 'Không tìm thấy hồ sơ.');
    const next: AccountProfile = { ...current, ...input.patch, uid: current.uid };
    this.profiles.set(input.uid, next);
    return { ...next };
  }
}

/** Models the server-side token verifier: only tokens this adapter issued resolve to a uid. */
class FakeSessionVerifier {
  readonly revokedTokens = new Set<string>();
  calls = 0;
  private readonly identity: FakeIdentityAdapter;

  constructor(identity: FakeIdentityAdapter) {
    this.identity = identity;
  }

  async verifySession(input: { idToken: string }): Promise<VerifiedSession | null> {
    this.calls += 1;
    if (this.revokedTokens.has(input.idToken)) return null;
    const uid = input.idToken.startsWith('token_') ? input.idToken.slice('token_'.length) : '';
    if (!uid || !this.identity.accounts.has(uid)) return null;
    return { uid };
  }
}

function makeService(policy?: Partial<AccountPolicy>) {
  const identity = new FakeIdentityAdapter();
  const firestore = new FakeFirestoreAdapter();
  const verify = new FakeSessionVerifier(identity);
  const service = new AccountService({
    identity,
    firestore,
    verifySession: (input) => verify.verifySession(input),
    policy,
    now: () => new Date(FIXED_NOW),
  });
  return { identity, firestore, verify, service };
}

/**
 * Bootstraps the one admin the test suite needs by writing the adapters directly. This is
 * the out-of-band path used to create the first admin; the service itself never grants the
 * role, so every other account must be promoted explicitly.
 */
async function seedAdminSession(
  identity: FakeIdentityAdapter,
  firestore: FakeFirestoreAdapter,
  service: AccountService,
  username = ROOT_ADMIN
) {
  const password = freshPassword();
  const created = await identity.createAccount({
    email: `${username}@example.test`,
    password,
    displayName: username,
  });
  const now = FIXED_NOW.toISOString();
  const profile: AccountProfile = {
    uid: created.uid,
    username,
    email: created.email,
    displayName: username,
    role: 'admin',
    legacyOwner: false,
    createdAt: now,
    updatedAt: now,
  };
  firestore.reservations.set(username, created.uid);
  firestore.profiles.set(created.uid, profile);
  const session = await service.login({ username, password });
  return { profile, password, session };
}

async function seed(service: AccountService, actor: AccountSession, username: string) {
  const password = freshPassword();
  const profile = await service.createAccount(actor, {
    username,
    email: `${username}@example.test`,
    password,
    displayName: username,
  });
  return { profile, password };
}

// ---------------------------------------------------------------------------
// Service behavior
// ---------------------------------------------------------------------------

describe('AccountService - creation and username reservation', () => {
  it('creates without side effects on construction and reserves the username once', async () => {
    const { identity, firestore, service } = makeService();

    // Construction must not touch either adapter.
    assert.equal(identity.createCount, 0);
    assert.equal(firestore.reserveCalls, 0);
    assert.equal(firestore.getOwnerCalls, 0);

    const { session: actor } = await seedAdminSession(identity, firestore, service);
    const password = freshPassword();
    const ownerCallsBefore = firestore.getOwnerCalls;
    const profile = await service.createAccount(actor, {
      username: 'Quasar',
      email: 'Quasar@Example.test',
      password,
      displayName: 'Quasar',
    });

    assert.equal(profile.username, 'quasar');
    assert.equal(profile.email, 'quasar@example.test');
    assert.equal(profile.role, 'user', 'username must not grant admin');
    assert.equal(profile.legacyOwner, false, 'username must not grant legacy ownership');
    assert.equal(firestore.reservations.get('quasar'), profile.uid);
    assert.equal(firestore.reserveCalls, 1);
    assert.equal(firestore.getOwnerCalls, ownerCallsBefore, 'creation must not read-before-write');
    assert.ok(!JSON.stringify(profile).includes(password), 'password leaked into profile');
  });

  it('never derives admin or legacy ownership from the username', async () => {
    const { identity, firestore, service } = makeService();
    const { session: actor } = await seedAdminSession(identity, firestore, service);
    const createsBefore = identity.createCount;

    const { profile: quasar } = await seed(service, actor, 'quasar');
    const { profile: legacy } = await seed(service, actor, 'hihihi');

    assert.equal(quasar.role, 'user');
    assert.equal(quasar.legacyOwner, false);
    assert.equal(legacy.role, 'user');
    assert.equal(legacy.legacyOwner, false);
    assert.equal(identity.createCount, createsBefore + 2);
  });

  it('rejects a second concurrent claim and removes the losing Auth account', async () => {
    const { identity, firestore, service } = makeService();
    const { session: actor } = await seedAdminSession(identity, firestore, service);
    const password = freshPassword();

    const outcomes = await Promise.allSettled([
      service.createAccount(actor, {
        username: 'shared_name',
        email: 'first@example.test',
        password,
      }),
      service.createAccount(actor, {
        username: 'shared_name',
        email: 'second@example.test',
        password,
      }),
    ]);

    const fulfilled = outcomes.filter((outcome) => outcome.status === 'fulfilled');
    const rejected = outcomes.filter((outcome) => outcome.status === 'rejected');
    assert.equal(fulfilled.length, 1);
    assert.equal(rejected.length, 1);
    assert.ok((rejected[0] as PromiseRejectedResult).reason instanceof AccountServiceError);
    assert.equal((rejected[0] as PromiseRejectedResult).reason.code, 'USERNAME_TAKEN');

    assert.equal(firestore.profiles.size, 2, 'admin plus the single winner');
    assert.equal(identity.accounts.size, 2, 'the loser Auth account was deleted');
    assert.equal(identity.deleteCount, 1);
    const owner = firestore.reservations.get('shared_name');
    assert.ok(owner);
    assert.ok(firestore.profiles.has(owner));
  });

  it('rolls back the reservation and Auth account when the profile write fails', async () => {
    const { identity, firestore, service } = makeService();
    const { session: actor } = await seedAdminSession(identity, firestore, service);
    const accountsBefore = identity.accounts.size;
    firestore.failNextProfileCreate = true;

    await assert.rejects(
      () =>
        service.createAccount(actor, {
          username: 'rollback_user',
          email: 'rollback@example.test',
          password: freshPassword(),
        }),
      expectCode('ADAPTER_FAILURE')
    );

    assert.equal(identity.accounts.size, accountsBefore);
    assert.equal(identity.deleteCount, 1);
    assert.equal(firestore.reservations.has('rollback_user'), false);
    assert.equal(firestore.profiles.size, 1);
  });

  it('reports a failed rollback instead of pretending the account is clean', async () => {
    const { identity, firestore, service } = makeService();
    const { session: actor } = await seedAdminSession(identity, firestore, service);
    await seed(service, actor, 'taken_name');
    identity.failNextDelete = true;

    await assert.rejects(
      () =>
        service.createAccount(actor, {
          username: 'taken_name',
          email: 'orphan@example.test',
          password: freshPassword(),
        }),
      expectCode('ROLLBACK_FAILED')
    );

    assert.equal(firestore.profiles.size, 2, 'the existing profile is untouched');
  });

  it('rejects empty passwords before calling the identity adapter', async () => {
    const { identity, firestore, service } = makeService();
    const { session: actor } = await seedAdminSession(identity, firestore, service);
    const createsBefore = identity.createCount;

    await assert.rejects(
      () =>
        service.createAccount(actor, {
          username: 'weak_user',
          email: 'weak@example.test',
          password: '',
        }),
      expectCode('WEAK_PASSWORD')
    );
    await assert.rejects(
      () =>
        service.createAccount(actor, {
          username: 'weak_user',
          email: 'weak@example.test',
          password: '',
        }),
      expectCode('WEAK_PASSWORD')
    );

    assert.equal(identity.createCount, createsBefore);
    for (const [index, password] of ['123456', 'weak_user', 'x'.repeat(129)].entries()) {
      await service.createAccount(actor, {
        username: `allowed_${index}`,
        email: `allowed${index}@example.test`,
        password,
      });
    }
    assert.equal(identity.createCount, createsBefore + 3);
  });
});

describe('AccountService - verified actor gate', () => {
  it('refuses construction without a session verifier', () => {
    const identity = new FakeIdentityAdapter();
    const firestore = new FakeFirestoreAdapter();

    assert.throws(
      () => new AccountService({ identity, firestore } as unknown as AccountServiceDeps),
      expectCode('VALIDATION')
    );
  });

  it('refuses account creation unless the actor is verified and stored as admin', async () => {
    const { identity, firestore, verify, service } = makeService();
    const { session: adminSession } = await seedAdminSession(identity, firestore, service);
    const { password: userPassword } = await seed(service, adminSession, 'plain_user');
    const userSession = await service.login({ username: 'plain_user', password: userPassword });

    const createsBefore = identity.createCount;
    const profilesBefore = firestore.profiles.size;
    const input = { username: 'sneaky', email: 'sneaky@example.test', password: freshPassword() };

    // No actor at all.
    await assert.rejects(
      () => service.createAccount(undefined as unknown as AccountSession, input),
      expectCode('UNAUTHENTICATED')
    );
    // A plain user.
    await assert.rejects(() => service.createAccount(userSession, input), expectCode('FORBIDDEN'));
    // A forged admin role on a user session.
    await assert.rejects(
      () => service.createAccount({ ...userSession, role: 'admin' }, input),
      expectCode('FORBIDDEN')
    );
    // A token the verifier never issued.
    await assert.rejects(
      () => service.createAccount({ ...adminSession, idToken: 'token_ghost' }, input),
      expectCode('UNAUTHENTICATED')
    );
    // A verified uid that disagrees with the one claimed by the session.
    await assert.rejects(
      () => service.createAccount({ ...adminSession, uid: userSession.uid }, input),
      expectCode('UNAUTHENTICATED')
    );

    assert.equal(identity.createCount, createsBefore, 'no Auth account may be created');
    assert.equal(firestore.profiles.size, profilesBefore);
    assert.equal(firestore.reservations.has('sneaky'), false);
    assert.ok(verify.calls > 0, 'the verifier must actually run');
  });

  it('rejects a session the verifier does not recognise', async () => {
    const { identity, firestore, verify, service } = makeService();
    const { session: adminSession } = await seedAdminSession(identity, firestore, service);
    const { profile, password } = await seed(service, adminSession, 'plain_user');
    const session = await service.login({ username: 'plain_user', password });

    const tampered: AccountSession = { ...session, idToken: 'token_not_issued' };
    await assert.rejects(() => service.readOwnProfile(tampered), expectCode('UNAUTHENTICATED'));
    await assert.rejects(
      () =>
        service.changePassword(tampered, {
          currentPassword: password,
          newPassword: freshPassword(),
        }),
      expectCode('UNAUTHENTICATED')
    );

    verify.revokedTokens.add(session.idToken);
    await assert.rejects(
      () => service.readProfile(session, profile.uid),
      expectCode('UNAUTHENTICATED')
    );
    assert.ok(verify.calls >= 3);
  });
});

describe('AccountService - login contracts', () => {
  it('logs in by username and returns the profile identity', async () => {
    const { identity, firestore, service } = makeService();
    const { session: actor } = await seedAdminSession(identity, firestore, service);
    const { profile, password } = await seed(service, actor, 'quake');

    const session = await service.login({ username: 'QUAKE', password });

    assert.equal(session.uid, profile.uid);
    assert.equal(session.username, 'quake');
    assert.equal(session.email, profile.email);
    assert.equal(session.role, 'user');
    assert.ok(session.idToken.length > 0);
    assert.ok(Date.parse(session.expiresAt) > FIXED_NOW.getTime());
    assert.ok(!JSON.stringify(session).includes(password), 'password leaked into session');
  });

  it('uses one generic error for unknown usernames and wrong passwords', async () => {
    const { identity, firestore, service } = makeService();
    const { session: actor } = await seedAdminSession(identity, firestore, service);
    const { password } = await seed(service, actor, 'quiet_user');

    await assert.rejects(
      () => service.login({ username: 'nobody_here', password: freshPassword() }),
      expectCode('INVALID_CREDENTIALS')
    );
    await assert.rejects(
      () => service.login({ username: 'quiet_user', password: freshPassword() }),
      expectCode('INVALID_CREDENTIALS')
    );
    assert.ok(password.length > 0);
  });

  it('logs in by email too', async () => {
    const { identity, firestore, service } = makeService();
    const { session: actor } = await seedAdminSession(identity, firestore, service);
    const { profile, password } = await seed(service, actor, 'mail_user');

    const session = await service.login({ username: profile.email, password });
    assert.equal(session.uid, profile.uid);
  });

  it('refuses an expired session', async () => {
    const { identity, firestore, service } = makeService();
    const { session: actor } = await seedAdminSession(identity, firestore, service);
    const { password } = await seed(service, actor, 'expired_user');
    const session = await service.login({ username: 'expired_user', password });

    const expired: AccountSession = {
      ...session,
      expiresAt: new Date(FIXED_NOW.getTime() - 1000).toISOString(),
    };
    await assert.rejects(() => service.readOwnProfile(expired), expectCode('UNAUTHENTICATED'));
  });
});

describe('AccountService - password changes', () => {
  it('requires the current password and does not update on failure', async () => {
    const { identity, firestore, service } = makeService();
    const { session: actor } = await seedAdminSession(identity, firestore, service);
    const { password } = await seed(service, actor, 'pw_user');
    const session = await service.login({ username: 'pw_user', password });
    const signInsBefore = identity.signInCount;

    await assert.rejects(
      () =>
        service.changePassword(session, {
          currentPassword: freshPassword(),
          newPassword: freshPassword(),
        }),
      expectCode('INVALID_CREDENTIALS')
    );

    assert.equal(identity.signInCount, signInsBefore + 1, 'reauth was attempted');
    assert.equal(identity.passwordUpdates.length, 0);
  });

  it('rejects an empty new password before re-authenticating', async () => {
    const { identity, firestore, service } = makeService();
    const { session: actor } = await seedAdminSession(identity, firestore, service);
    const { password } = await seed(service, actor, 'pw_user');
    const session = await service.login({ username: 'pw_user', password });
    const signInsBefore = identity.signInCount;

    await assert.rejects(
      () =>
        service.changePassword(session, {
          currentPassword: password,
          newPassword: '',
        }),
      expectCode('WEAK_PASSWORD')
    );

    assert.equal(identity.signInCount, signInsBefore);
    assert.equal(identity.passwordUpdates.length, 0);
  });

  it('updates the password only after re-authenticating', async () => {
    const { identity, firestore, service } = makeService();
    const { session: actor } = await seedAdminSession(identity, firestore, service);
    const { profile, password } = await seed(service, actor, 'pw_user');
    const session = await service.login({ username: 'pw_user', password });
    const nextPassword = freshPassword();

    const result = await service.changePassword(session, {
      currentPassword: password,
      newPassword: nextPassword,
    });

    assert.deepEqual(result, { changed: true, uid: profile.uid });
    assert.equal(identity.passwordUpdates.length, 1);
    assert.equal(identity.passwordUpdates[0].newPassword, nextPassword);

    await assert.rejects(
      () => identity.signInWithPassword({ email: profile.email, password }),
      expectCode('INVALID_CREDENTIALS')
    );
    const relogin = await service.login({ username: 'pw_user', password: nextPassword });
    assert.equal(relogin.uid, profile.uid);
  });
});

describe('AccountService - per-UID ownership and authorization', () => {
  it('denies reading another account unless the actor is admin', async () => {
    const { identity, firestore, service } = makeService();
    const { session: adminSession } = await seedAdminSession(identity, firestore, service);
    const { password: userPassword } = await seed(service, adminSession, 'plain_user');
    const userSession = await service.login({ username: 'plain_user', password: userPassword });

    const adminProfile = await service.readProfile(adminSession, adminSession.uid);
    assert.equal(adminProfile.username, ROOT_ADMIN);

    await assert.rejects(
      () => service.readProfile(userSession, adminSession.uid),
      expectCode('FORBIDDEN')
    );

    const visible = await service.readProfile(adminSession, userSession.uid);
    assert.equal(visible.username, 'plain_user');
  });

  it('blocks non-admins from role and legacy-owner changes', async () => {
    const { identity, firestore, service } = makeService();
    const { session: adminSession, profile: adminProfile } = await seedAdminSession(
      identity,
      firestore,
      service
    );
    const { password: userPassword } = await seed(service, adminSession, 'plain_user');
    const userSession = await service.login({ username: 'plain_user', password: userPassword });

    await assert.rejects(
      () => service.setRole(userSession, userSession.uid, 'admin'),
      expectCode('FORBIDDEN')
    );
    await assert.rejects(
      () => service.setLegacyOwner(userSession, userSession.uid, true),
      expectCode('FORBIDDEN')
    );
    await assert.rejects(
      () => service.setRole(adminSession, adminProfile.uid, 'user'),
      expectCode('FORBIDDEN')
    );
    assert.equal(firestore.patchCalls, 0);
  });

  it('ignores a forged admin role on the client session', async () => {
    const { identity, firestore, verify, service } = makeService();
    const { session: adminSession } = await seedAdminSession(identity, firestore, service);
    const { profile: userProfile, password } = await seed(service, adminSession, 'plain_user');
    const userSession = await service.login({ username: 'plain_user', password });
    const forged: AccountSession = { ...userSession, role: 'admin' };
    const callsBefore = verify.calls;

    await assert.rejects(
      () => service.setRole(forged, userProfile.uid, 'admin'),
      expectCode('FORBIDDEN')
    );
    await assert.rejects(
      () => service.setLegacyOwner(forged, userProfile.uid, true),
      expectCode('FORBIDDEN')
    );
    await assert.rejects(
      () => service.readProfile(forged, adminSession.uid),
      expectCode('FORBIDDEN')
    );

    assert.equal(firestore.profiles.get(userProfile.uid)?.role, 'user');
    assert.equal(firestore.profiles.get(userProfile.uid)?.legacyOwner, false);
    assert.equal(firestore.patchCalls, 0);
    assert.ok(verify.calls > callsBefore, 'the verifier must run for every session method');
  });

  it('lets an admin promote a user and toggle legacy ownership', async () => {
    const { identity, firestore, service } = makeService();
    const { session: adminSession } = await seedAdminSession(identity, firestore, service);
    const { profile: userProfile, password: userPassword } = await seed(
      service,
      adminSession,
      'plain_user'
    );

    const promoted = await service.setRole(adminSession, userProfile.uid, 'admin');
    assert.equal(promoted.role, 'admin');

    const relogin = await service.login({ username: 'plain_user', password: userPassword });
    assert.equal(relogin.role, 'admin');

    const unflagged = await service.setLegacyOwner(adminSession, userProfile.uid, false);
    assert.equal(unflagged.legacyOwner, false);
    const reflagged = await service.setLegacyOwner(adminSession, userProfile.uid, true);
    assert.equal(reflagged.legacyOwner, true);
  });
});

describe('AccountService - rename requires re-authentication', () => {
  it('keeps uid, email, role and legacy flag while moving the reservation', async () => {
    const { identity, firestore, service } = makeService();
    const { session: adminSession } = await seedAdminSession(identity, firestore, service);
    const { profile, password } = await seed(service, adminSession, 'legacy_user');
    const session = await service.login({ username: 'legacy_user', password });
    const createCountBefore = identity.createCount;
    const signInsBefore = identity.signInCount;

    // The legacy flag is granted by an admin, never by the username.
    await service.setLegacyOwner(adminSession, profile.uid, true);

    const renamed = await service.changeUsername(session, {
      newUsername: 'legacy_renamed',
      currentPassword: password,
    });

    assert.equal(identity.signInCount, signInsBefore + 1, 'the rename re-authenticated');

    assert.equal(renamed.uid, profile.uid);
    assert.equal(renamed.email, profile.email);
    assert.equal(renamed.role, 'user');
    assert.equal(renamed.legacyOwner, true);
    assert.equal(renamed.username, 'legacy_renamed');
    assert.equal(renamed.createdAt, profile.createdAt);

    assert.equal(identity.createCount, createCountBefore, 'Auth identity must not be recreated');
    assert.equal(identity.deleteCount, 0);
    assert.equal(firestore.reservations.has('legacy_user'), false);
    assert.equal(firestore.reservations.get('legacy_renamed'), profile.uid);
    assert.equal(firestore.profiles.get(profile.uid)?.username, 'legacy_renamed');

    // The session still works because ownership is keyed by uid, not username.
    const ownProfile = await service.readOwnProfile(session);
    assert.equal(ownProfile.uid, profile.uid);
  });

  it('writes nothing when the current password is missing or wrong', async () => {
    const { identity, firestore, service } = makeService();
    const { session: adminSession } = await seedAdminSession(identity, firestore, service);
    const { profile, password } = await seed(service, adminSession, 'plain_user');
    const session = await service.login({ username: 'plain_user', password });
    const reserveCallsBefore = firestore.reserveCalls;
    const patchCallsBefore = firestore.patchCalls;
    const signInsBefore = identity.signInCount;

    await assert.rejects(
      () =>
        service.changeUsername(session, {
          newUsername: 'missing_password',
        } as ChangeUsernameInput),
      expectCode('VALIDATION')
    );
    assert.equal(identity.signInCount, signInsBefore, 'no re-authentication without a password');

    await assert.rejects(
      () =>
        service.changeUsername(session, {
          newUsername: 'wrong_password',
          currentPassword: freshPassword(),
        }),
      expectCode('INVALID_CREDENTIALS')
    );
    assert.equal(identity.signInCount, signInsBefore + 1, 're-authentication was attempted');

    assert.equal(firestore.reserveCalls, reserveCallsBefore, 'no claim before re-authentication');
    assert.equal(firestore.patchCalls, patchCallsBefore, 'no profile write before re-authentication');
    assert.equal(firestore.profiles.get(profile.uid)?.username, 'plain_user');
    assert.equal(firestore.reservations.get('plain_user'), profile.uid);
    assert.equal(firestore.reservations.has('missing_password'), false);
    assert.equal(firestore.reservations.has('wrong_password'), false);
  });

  it('refuses a re-authentication that resolves to a different uid', async () => {
    const { identity, firestore, service } = makeService();
    const { session: adminSession } = await seedAdminSession(identity, firestore, service);
    const { profile, password } = await seed(service, adminSession, 'plain_user');
    const session = await service.login({ username: 'plain_user', password });
    const reserveCallsBefore = firestore.reserveCalls;
    const patchCallsBefore = firestore.patchCalls;

    const originalSignIn = identity.signInWithPassword.bind(identity);
    identity.signInWithPassword = async () => ({
      uid: 'uid_impostor',
      idToken: 'token_uid_impostor',
      refreshToken: 'refresh_uid_impostor',
      expiresInSeconds: 3600,
    });
    try {
      await assert.rejects(
        () =>
          service.changeUsername(session, {
            newUsername: 'stolen_name',
            currentPassword: password,
          }),
        expectCode('INVALID_CREDENTIALS')
      );
    } finally {
      identity.signInWithPassword = originalSignIn;
    }

    assert.equal(firestore.reserveCalls, reserveCallsBefore);
    assert.equal(firestore.patchCalls, patchCallsBefore);
    assert.equal(firestore.reservations.has('stolen_name'), false);
    assert.equal(firestore.profiles.get(profile.uid)?.username, 'plain_user');
  });

  it('refuses a username already claimed by someone else', async () => {
    const { identity, firestore, service } = makeService();
    const { session: adminSession } = await seedAdminSession(identity, firestore, service);
    const { password: userPassword } = await seed(service, adminSession, 'plain_user');
    const { session: otherSession } = await seedAdminSession(
      identity,
      firestore,
      service,
      'other_admin'
    );
    const userSession = await service.login({ username: 'plain_user', password: userPassword });

    await assert.rejects(
      () =>
        service.changeUsername(userSession, {
          newUsername: 'other_admin',
          currentPassword: userPassword,
        }),
      expectCode('USERNAME_TAKEN')
    );

    assert.equal(firestore.profiles.get(userSession.uid)?.username, 'plain_user');
    assert.equal(firestore.reservations.get('plain_user'), userSession.uid);
    assert.equal(firestore.reservations.get('other_admin'), otherSession.uid);
    assert.equal(firestore.patchCalls, 0);
  });

  it('releases the new claim and keeps the old username when the profile write fails', async () => {
    const { identity, firestore, service } = makeService();
    const { session: adminSession } = await seedAdminSession(identity, firestore, service);
    const { profile, password } = await seed(service, adminSession, 'plain_user');
    const session = await service.login({ username: 'plain_user', password });
    firestore.failNextProfilePatch = true;

    await assert.rejects(
      () =>
        service.changeUsername(session, {
          newUsername: 'renamed_elsewhere',
          currentPassword: password,
        }),
      expectCode('ADAPTER_FAILURE')
    );

    assert.equal(firestore.profiles.get(profile.uid)?.username, 'plain_user');
    assert.equal(firestore.reservations.get('plain_user'), profile.uid);
    assert.equal(firestore.reservations.has('renamed_elsewhere'), false);
  });
});

// ---------------------------------------------------------------------------
// REST adapter wiring (fake HTTP only, never the real network)
// ---------------------------------------------------------------------------

function recordingHttp(handler: (request: HttpRequest) => HttpResponse | Promise<HttpResponse>) {
  const requests: HttpRequest[] = [];
  const http: HttpAdapter = {
    async send(request: HttpRequest): Promise<HttpResponse> {
      requests.push(request);
      return handler(request);
    },
  };
  return { http, requests };
}

describe('REST adapters - injected transport', () => {
  it('does not perform any request at construction time', async () => {
    const { http, requests } = recordingHttp(() => ({
      status: 200,
      body: { localId: 'uid_x', idToken: 'token_x', expiresIn: '3600' },
    }));
    const apiKey = randomUUID();
    const accessToken = randomUUID();

    const identity = createIdentityToolkitAdapter({ apiKey, http });
    createFirestoreRestAdapter({ projectId: 'demo-project', accessToken, http });

    assert.equal(requests.length, 0, 'adapters must stay inert until called');

    await identity.signInWithPassword({
      email: 'someone@example.test',
      password: freshPassword(),
    });

    assert.equal(requests.length, 1);
    assert.match(requests[0].url, /identitytoolkit\.googleapis\.com/);
    assert.ok(requests[0].url.includes(`key=${encodeURIComponent(apiKey)}`));
  });

  it('claims a username with one exists:false commit', async () => {
    const { http, requests } = recordingHttp(() => ({ status: 200, body: {} }));
    const adapter = createFirestoreRestAdapter({
      projectId: 'demo-project',
      accessToken: randomUUID(),
      http,
    });

    const result = await adapter.reserveUsername({
      username: 'quasar',
      uid: 'uid_quasar',
      now: FIXED_NOW.toISOString(),
    });

    assert.deepEqual(result, { ok: true, acquired: true });
    assert.equal(requests.length, 1, 'claim must be a single atomic write');
    assert.match(requests[0].url, /documents:commit$/);

    const payload = JSON.parse(requests[0].body ?? '{}');
    assert.equal(payload.writes.length, 1);
    assert.equal(payload.writes[0].currentDocument.exists, false);
    assert.ok(payload.writes[0].update.name.endsWith('/usernameReservations/quasar'));
  });

  it('reports the existing owner when the atomic claim loses', async () => {
    const { http, requests } = recordingHttp((request) => {
      if (request.url.endsWith(':commit')) {
        return {
          status: 400,
          body: { error: { status: 'FAILED_PRECONDITION', message: 'Already exists' } },
        };
      }
      return {
        status: 200,
        body: { fields: { uid: { stringValue: 'uid_other' } } },
      };
    });
    const adapter = createFirestoreRestAdapter({
      projectId: 'demo-project',
      accessToken: randomUUID(),
      http,
    });

    const result = await adapter.reserveUsername({
      username: 'quasar',
      uid: 'uid_quasar',
      now: FIXED_NOW.toISOString(),
    });

    assert.deepEqual(result, { ok: false, ownerUid: 'uid_other' });
    assert.equal(requests.length, 2);
  });

  it('fails fast when no credential is injected', () => {
    assert.throws(
      () => createIdentityToolkitAdapter({ apiKey: '' }),
      expectCode('VALIDATION')
    );
    assert.throws(
      () => createFirestoreRestAdapter({ projectId: 'demo-project', accessToken: '' }),
      expectCode('VALIDATION')
    );
  });
});
