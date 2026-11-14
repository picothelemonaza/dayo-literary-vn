import assert from 'node:assert/strict';
import { test } from 'node:test';
import { accountStorage, createAccountStorage, setAccountStorageScope } from './accountStorage.js';

test('account caches isolate users, preserve legacy data and block stale writers', () => {
  const entries = new Map<string, string>([['dayo_sessions', 'legacy-private-data']]);
  const previousWindow = globalThis.window;
  Object.defineProperty(globalThis, 'window', { configurable: true, value: { localStorage: {
    getItem: (key: string) => entries.get(key) ?? null,
    setItem: (key: string, value: string) => entries.set(key, value),
    removeItem: (key: string) => entries.delete(key),
  } } });
  try {
    assert.equal(accountStorage.getItem('dayo_sessions'), null);
    setAccountStorageScope('alice');
    const alice = createAccountStorage('alice');
    alice.setItem('dayo_sessions', 'alice-chat');
    alice.setItem('rp_theme', 'dark');
    setAccountStorageScope('bob');
    const bob = createAccountStorage('bob');
    assert.equal(bob.getItem('dayo_sessions'), null);
    assert.equal(bob.getItem('rp_theme'), 'dark');
    alice.setItem('dayo_sessions', 'stale-write');
    bob.setItem('dayo_sessions', 'bob-chat');
    setAccountStorageScope('alice');
    assert.equal(alice.getItem('dayo_sessions'), 'alice-chat');
    setAccountStorageScope(null);
    alice.removeItem('dayo_sessions');
    assert.equal(accountStorage.getItem('dayo_sessions'), null);
    assert.equal(entries.get('dayo_sessions'), 'legacy-private-data');
    assert.equal(entries.get('dayo_account:bob:dayo_sessions'), 'bob-chat');
  } finally {
    setAccountStorageScope(null);
    Object.defineProperty(globalThis, 'window', { configurable: true, value: previousWindow });
  }
});
