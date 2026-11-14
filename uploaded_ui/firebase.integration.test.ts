import assert from 'node:assert/strict';
import { once } from 'node:events';
import { test } from 'node:test';
import { initializeApp, deleteApp } from 'firebase-admin/app';
import { getAuth } from 'firebase-admin/auth';
import { getFirestore } from 'firebase-admin/firestore';

const enabled = Boolean(process.env.FIREBASE_AUTH_EMULATOR_HOST && process.env.FIRESTORE_EMULATOR_HOST);

test('real API entrypoint: Firebase login, roles, account creation, rename and revocation', { skip: !enabled }, async () => {
  const projectId = process.env.GCLOUD_PROJECT;
  assert.ok(projectId?.startsWith('demo-'), 'Integration test must never target a live project.');
  const admin = initializeApp({ projectId }, `integration-${Date.now()}`);
  const auth = getAuth(admin);
  const db = getFirestore(admin);
  const suffix = Date.now().toString(36);
  const email = `owner-${suffix}@example.invalid`;
  const password = 'Testing-Password-937!';
  process.env.DAYO_FIREBASE_ADMIN_EMAIL = email;
  process.env.FIREBASE_WEB_API_KEY = 'demo-key';
  const owner = await auth.createUser({ email, password });
  const { app } = await import('./apiApp.js');
  const server = app.listen(0, '127.0.0.1');
  await once(server, 'listening');
  const address = server.address();
  assert.ok(address && typeof address !== 'string');
  const base = `http://127.0.0.1:${address.port}`;
  const request = async (path: string, body?: object, cookie?: string) => {
    const response = await fetch(`${base}${path}`, {
      method: body ? 'POST' : 'GET',
      headers: { 'Content-Type': 'application/json', ...(cookie ? { Cookie: cookie } : {}) },
      ...(body ? { body: JSON.stringify(body) } : {}),
    });
    return { status: response.status, cookie: response.headers.get('set-cookie')?.split(';')[0], data: await response.json() };
  };
  const signIn = async (signInEmail: string, signInPassword: string) => {
    const response = await fetch(`http://${process.env.FIREBASE_AUTH_EMULATOR_HOST}/identitytoolkit.googleapis.com/v1/accounts:signInWithPassword?key=demo-key`, {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: signInEmail, password: signInPassword, returnSecureToken: true }),
    });
    assert.equal(response.status, 200);
    return (await response.json()).idToken as string;
  };
  try {
    assert.equal((await request('/api/auth/firebase/session')).status, 401);
    const login = await request('/api/auth/firebase/session', { idToken: await signIn(email, password) });
    assert.equal(login.status, 200, JSON.stringify(login.data));
    assert.equal(login.data.session.uid, owner.uid);
    assert.equal(login.data.session.role, 'admin');
    assert.match(login.data.session.username, /^user_[a-f0-9]{8}$/);
    assert.ok(login.cookie);
    assert.equal((await request('/api/auth/session', undefined, login.cookie)).status, 200);
    const username = `guest_${suffix}`;
    const created = await request('/api/admin/accounts', { username, password }, login.cookie);
    assert.equal(created.status, 201, JSON.stringify(created.data));
    const resolved = await request('/api/auth/firebase/resolve-login', { username, password });
    assert.equal(resolved.status, 200, JSON.stringify(resolved.data));
    const guest = await request('/api/auth/firebase/session', { idToken: await signIn(resolved.data.email, password) });
    assert.equal(guest.status, 200);
    assert.equal(guest.data.session.role, 'user');
    assert.equal((await request('/api/admin/accounts', undefined, guest.cookie)).status, 403);
    assert.equal((await request('/api/sync/info', undefined, guest.cookie)).status, 200);
    const renamed = `renamed_${suffix}`;
    assert.equal((await request('/api/auth/change-username', { username: renamed, password }, guest.cookie)).status, 200);
    assert.equal((await request('/api/auth/firebase/resolve-login', { username, password })).status, 401);
    assert.equal((await request('/api/auth/firebase/resolve-login', { username: renamed, password })).status, 200);
    const nextPassword = 'Changed-Password-492!';
    const changed = await request('/api/auth/change-password', { currentPassword: password, newPassword: nextPassword }, guest.cookie);
    assert.equal(changed.status, 200, JSON.stringify(changed.data));
    // Explicit revocation in the past avoids the emulator's one-second timestamp granularity.
    await auth.updateUser(guest.data.session.uid, { disabled: true });
    assert.equal((await request('/api/auth/session', undefined, guest.cookie)).status, 401);
    const logout = await request('/api/auth/firebase/logout', {}, login.cookie);
    assert.equal(logout.status, 200);
    assert.equal(logout.cookie, 'dayo_fb_session=');
  } finally {
    await new Promise<void>((resolve) => server.close(() => resolve()));
    const profiles = await db.collection('accountProfiles').where('email', '==', email).get();
    assert.ok(profiles.size <= 1);
    await deleteApp(admin);
  }
});
