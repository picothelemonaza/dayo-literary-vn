import assert from 'node:assert/strict';
import test from 'node:test';
import {
  bootstrapLocalDb,
  getHydratedItem,
  getHydratedSessionMessages,
  onLocalDbError,
  persistWorkspaceMessages,
  resetLocalDbForTests,
  setLocalItem,
  setSessionMessages,
} from './localDb.js';

function createMockIndexedDb() {
  const stores = new Map<string, Map<IDBValidKey, unknown>>([
    ['kv', new Map()],
    ['session_messages', new Map()],
  ]);

  const makeTx = (storeNames: string | string[]) => {
    const names = Array.isArray(storeNames) ? storeNames : [storeNames];
    const tx: any = {
      oncomplete: null as null | (() => void),
      onerror: null as null | (() => void),
      onabort: null as null | (() => void),
      error: null,
      objectStore(name: string) {
        if (!names.includes(name)) throw new Error(`Unknown store ${name}`);
        const map = stores.get(name)!;
        return {
          put(value: unknown, key?: IDBValidKey) {
            const k = key ?? (value as any).sessionId;
            map.set(k, structuredClone(value));
            return {};
          },
          delete(key: IDBValidKey) {
            map.delete(key);
            return {};
          },
          openCursor() {
            const req: any = { onsuccess: null, onerror: null, result: null };
            const entries = [...map.entries()];
            let idx = 0;
            const step = () => {
              if (idx >= entries.length) {
                req.result = null;
                req.onsuccess?.();
                return;
              }
              const [k, v] = entries[idx++];
              req.result = {
                key: k,
                value: structuredClone(v),
                continue: () => queueMicrotask(step),
              };
              req.onsuccess?.();
            };
            queueMicrotask(step);
            return req;
          },
        };
      },
    };
    queueMicrotask(() => tx.oncomplete?.());
    return tx;
  };

  const db: any = {
    objectStoreNames: {
      contains: (name: string) => stores.has(name),
    },
    createObjectStore: (name: string) => {
      if (!stores.has(name)) stores.set(name, new Map());
    },
    transaction: (storeNames: string | string[]) => makeTx(storeNames),
    close: () => {},
  };

  const factory: any = {
    open() {
      const req: any = { onupgradeneeded: null, onsuccess: null, onerror: null, onblocked: null, result: db };
      queueMicrotask(() => {
        req.onupgradeneeded?.();
        req.onsuccess?.();
      });
      return req;
    },
  };

  return { factory, stores };
}

test('bootstrapLocalDb migrates workspace localStorage keys once and preserves legacy account caches', async () => {
  resetLocalDbForTests();
  await new Promise((r) => setTimeout(r, 5));
  const { factory, stores } = createMockIndexedDb();
  const lsMap = new Map<string, string>([
    ['dayo_characters', JSON.stringify([{ id: 'c1', name: 'Lan' }])],
    ['dayo_guest_messages', JSON.stringify({ s1: [{ id: 'm1', role: 'user', content: 'Hi' }] })],
    ['dayo_account:local-guest:dayo_ai_model', 'test-model'],
    ['dayo_account:u1:dayo_ai_model', 'private-model'],
    ['dayo:acct:u1:dayo_characters', JSON.stringify([{ id: 'legacy', name: 'Legacy' }])],
  ]);

  (globalThis as any).indexedDB = factory;
  (globalThis as any).window = {
    localStorage: {
      length: lsMap.size,
      key: (index: number) => [...lsMap.keys()][index] ?? null,
      getItem: (k: string) => lsMap.get(k) ?? null,
      setItem: (k: string, v: string) => lsMap.set(k, v),
    },
  };

  await bootstrapLocalDb();

  assert.equal(getHydratedItem('dayo_ai_model'), 'test-model');
  assert.equal(getHydratedItem('dayo_characters'), JSON.stringify([{ id: 'c1', name: 'Lan' }]));
  assert.deepEqual(getHydratedSessionMessages('s1'), [{ id: 'm1', role: 'user', content: 'Hi' }]);
  assert.equal(stores.get('kv')!.get('__migrated_local_workspace_v1'), 'true');
  assert.equal(lsMap.get('dayo:acct:u1:dayo_characters'), JSON.stringify([{ id: 'legacy', name: 'Legacy' }]));

  await setLocalItem('dayo_active_session_id', 's1');
  assert.equal(getHydratedItem('dayo_active_session_id'), 's1');
  await setSessionMessages('s1', [{ id: 'm1', role: 'user', content: 'Updated' }]);
  assert.deepEqual(getHydratedSessionMessages('s1'), [{ id: 'm1', role: 'user', content: 'Updated' }]);
});

test('localDb surfaces errors visibly when IndexedDB is unavailable', async () => {
  resetLocalDbForTests();
  await new Promise((r) => setTimeout(r, 5));
  delete (globalThis as any).indexedDB;

  await assert.rejects(() => bootstrapLocalDb(), /IndexedDB/);

  let seenError: unknown = null;
  const unsub = onLocalDbError((err) => {
    seenError = err;
  });
  await assert.rejects(() => setLocalItem('dayo_active_session_id', 's2'), /IndexedDB/);
  unsub();
  assert.ok(seenError instanceof Error);
});

test('bootstrapLocalDb rejects when another tab holds the Web Lock', async () => {
  resetLocalDbForTests();
  await new Promise((r) => setTimeout(r, 5));
  await new Promise((r) => setTimeout(r, 5));
  const { factory } = createMockIndexedDb();
  (globalThis as any).indexedDB = factory;
  const origNavDesc = Object.getOwnPropertyDescriptor(globalThis, 'navigator');
  Object.defineProperty(globalThis, 'navigator', {
    configurable: true,
    value: {
      locks: {
        request: (_name: string, _opts: unknown, cb: (lock: unknown) => Promise<void>) => cb(null),
      },
    },
  });

  try {
    await assert.rejects(() => bootstrapLocalDb(), /Một tab Dayo khác đang mở/);
  } finally {
    if (origNavDesc) Object.defineProperty(globalThis, 'navigator', origNavDesc);
  }
});

test('aborted IndexedDB write and delete do not advance durable snapshot and retry cleanly', async () => {
  resetLocalDbForTests();
  await new Promise((r) => setTimeout(r, 5));
  const { factory, stores } = createMockIndexedDb();
  (globalThis as any).indexedDB = factory;
  (globalThis as any).window = {
    localStorage: {
      getItem: () => null,
      setItem: () => {},
    },
  };

  await bootstrapLocalDb();
  await setLocalItem('dayo_active_session_id', 's1');
  await setSessionMessages('s1', [{ id: 'm1', role: 'user', content: 'Initial' }]);

  // Force next transaction to abort
  const origTx = (factory as any).open;
  let shouldAbort = true;
  const dbRef = await new Promise<any>((resolve) => {
    const req = origTx.call(factory);
    req.onsuccess = () => resolve(req.result);
  });
  const origDbTx = dbRef.transaction.bind(dbRef);
  dbRef.transaction = (storeNames: string | string[]) => {
    const tx = origDbTx(storeNames);
    if (shouldAbort) {
      Object.defineProperty(tx, 'oncomplete', {
        set() {},
        get() { return null; },
        configurable: true,
      });
      queueMicrotask(() => {
        tx.error = new Error('Simulated abort');
        tx.onabort?.();
      });
    }
    return tx;
  };
  // Re-open with patched dbRef
  resetLocalDbForTests();
  await new Promise((r) => setTimeout(r, 5));
  await new Promise((r) => setTimeout(r, 5));
  (globalThis as any).indexedDB = {
    open() {
      const req: any = { onupgradeneeded: null, onsuccess: null, onerror: null, onblocked: null, result: dbRef };
      queueMicrotask(() => {
        req.onupgradeneeded?.();
        req.onsuccess?.();
      });
      return req;
    },
  };
  shouldAbort = false;
  await bootstrapLocalDb();
  await setLocalItem('dayo_active_session_id', 's1');
  await setSessionMessages('s1', [{ id: 'm1', role: 'user', content: 'Initial' }]);

  shouldAbort = true;
  await assert.rejects(() => setLocalItem('dayo_active_session_id', 's2'), /Simulated abort/);
  assert.equal(getHydratedItem('dayo_active_session_id'), 's1');

  const { deleteSessionMessages, removeLocalItem } = await import('./localDb.js');
  await assert.rejects(() => removeLocalItem('dayo_active_session_id'), /Simulated abort/);
  assert.equal(getHydratedItem('dayo_active_session_id'), 's1');

  await assert.rejects(() => setSessionMessages('s1', [{ id: 'm2', role: 'user', content: 'Aborted' }]), /Simulated abort/);
  assert.deepEqual(getHydratedSessionMessages('s1'), [{ id: 'm1', role: 'user', content: 'Initial' }]);

  await assert.rejects(() => deleteSessionMessages('s1'), /Simulated abort/);
  assert.deepEqual(getHydratedSessionMessages('s1'), [{ id: 'm1', role: 'user', content: 'Initial' }]);

  // Retry succeeds
  shouldAbort = false;
  await setLocalItem('dayo_active_session_id', 's2');
  assert.equal(getHydratedItem('dayo_active_session_id'), 's2');
  await deleteSessionMessages('s1');
  assert.deepEqual(getHydratedSessionMessages('s1'), []);
  assert.equal(stores.get('session_messages')!.has('s1'), false);

  // FIFO: A succeeds, B aborts -> cache reflects A; then in-flight revert to A2 and in-flight delete
  shouldAbort = false;
  await setLocalItem('k_fifo', 'A');
  shouldAbort = true;
  await assert.rejects(() => setLocalItem('k_fifo', 'B'), /Simulated abort/);
  assert.equal(getHydratedItem('k_fifo'), 'A');
  shouldAbort = false;
  await setLocalItem('k_fifo', 'A2');
  assert.equal(getHydratedItem('k_fifo'), 'A2');

  const pNew = setSessionMessages('s_new', [{ id: 'm1', role: 'user', content: 'New' }]);
  const pDel = deleteSessionMessages('s_new');
  await Promise.all([pNew, pDel]);
  assert.deepEqual(getHydratedSessionMessages('s_new'), []);
  assert.equal(stores.get('session_messages')!.has('s_new'), false);
});

test('workspace persistence retains the previous reply during regeneration and removes deleted histories', async () => {
  resetLocalDbForTests();
  await new Promise((r) => setTimeout(r, 5));
  const { factory, stores } = createMockIndexedDb();
  Object.assign(globalThis, { indexedDB: factory, window: {} });
  await bootstrapLocalDb();
  const user = { id: 'u1', role: 'user', content: 'Hello' };
  const model = { id: 'm1', role: 'model', content: 'Original' };
  await setSessionMessages('s1', [user, model]);
  const draft = { ...model, content: 'Partial' };
  await persistWorkspaceMessages({ s1: [user, draft] }, 's1');
  assert.deepEqual(getHydratedSessionMessages('s1'), [user, model]);
  await persistWorkspaceMessages({ s1: [user, { ...draft, content: 'Final' }] });
  assert.deepEqual(stores.get('session_messages')!.get('s1'), {
    sessionId: 's1',
    messages: [user, { ...draft, content: 'Final' }],
  });
  await persistWorkspaceMessages({});
  assert.equal(stores.get('session_messages')!.has('s1'), false);
});

test('workspace snapshots preserve a revert and deletion queued behind unfinished writes', async () => {
  resetLocalDbForTests();
  await globalThis.navigator?.locks?.request('dayo_local_workspace_writer', () => undefined);
  const { factory, stores } = createMockIndexedDb();
  Object.assign(globalThis, { indexedDB: factory, window: {} });
  await bootstrapLocalDb();
  const original = { id: 'm1', role: 'user', content: 'Original' };
  const edited = { ...original, content: 'Edited' };
  await setSessionMessages('s1', [original]);
  await Promise.all([
    persistWorkspaceMessages({ s1: [edited], s2: [edited] }),
    persistWorkspaceMessages({ s1: [original] }),
  ]);
  assert.deepEqual(getHydratedSessionMessages('s1'), [original]);
  assert.deepEqual(stores.get('session_messages')!.get('s1'), { sessionId: 's1', messages: [original] });
  assert.equal(stores.get('session_messages')!.has('s2'), false);
});
