/**
 * Local-only IndexedDB storage for Dayo workspace data.
 *
 * - Hydrates all workspace state before React renders (`bootstrapLocalDb`).
 * - Migrates legacy un-scoped `localStorage` workspace keys once after a
 *   successful IndexedDB transaction, while preserving `dayo:acct:*` caches.
 * - Stores per-session message histories in `session_messages` to avoid large
 *   synchronous JSON blobs.
 * - Surfaces open/upgrade/write failures visibly; never silently falls back to
 *   `localStorage`.
 */

const DB_NAME = 'dayo_local_db';
const DB_VERSION = 1;
const KV_STORE = 'kv';
const MESSAGES_STORE = 'session_messages';
const MIGRATION_KEY = '__migrated_local_workspace_v1';

const kvCache = new Map<string, string>();
const messagesCache = new Map<string, unknown[]>();
const kvQueues = new Map<string, Promise<void>>();
const msgQueues = new Map<string, Promise<void>>();
const errorListeners = new Set<(err: Error) => void>();

let dbInstance: IDBDatabase | null = null;
let bootstrapPromise: Promise<void> | null = null;
let releaseWriterLock: (() => void) | null = null;

function enqueueOp(queues: Map<string, Promise<void>>, key: string, op: () => Promise<void>): Promise<void> {
  const prev = queues.get(key) ?? Promise.resolve();
  const next = prev.catch(() => {}).then(op);
  const tail = next.catch(() => {});
  queues.set(key, tail);
  tail.then(() => {
    if (queues.get(key) === tail) queues.delete(key);
  });
  return next;
}

async function acquireSingleWriterLock(): Promise<void> {
  const nav = typeof navigator !== 'undefined' ? navigator : null;
  if (!nav?.locks) {
    if (typeof document !== 'undefined') {
      throw new Error('Dayo requires Web Locks to protect local data. Open it on localhost or HTTPS in a supported browser.');
    }
    return;
  }
  await new Promise<void>((resolve, reject) => {
    nav.locks
      .request('dayo_local_workspace_writer', { ifAvailable: true }, (lock: unknown) => {
        if (!lock) {
          reject(
            new Error(
              'Một tab Dayo khác đang mở và giữ quyền ghi dữ liệu cục bộ. Vui lòng đóng tab kia hoặc sử dụng tab đang hoạt động để tránh ghi đè dữ liệu.'
            )
          );
          return;
        }
        resolve();
        return new Promise<void>((holdResolve) => {
          releaseWriterLock = holdResolve;
        });
      })
      .catch((err: unknown) => {
        reject(err instanceof Error ? err : new Error(String(err || 'Không thể khóa quyền ghi cục bộ.')));
      });
  });
}

function notifyError(err: unknown): Error {
  const error = err instanceof Error ? err : new Error(String(err || 'IndexedDB error'));
  for (const listener of errorListeners) {
    try {
      listener(error);
    } catch {
      // ignore listener errors
    }
  }
  return error;
}

export function onLocalDbError(listener: (err: Error) => void): () => void {
  errorListeners.add(listener);
  return () => errorListeners.delete(listener);
}

function openDatabase(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === 'undefined') {
      reject(new Error('Trình duyệt không hỗ trợ IndexedDB. Không thể lưu dữ liệu cục bộ.'));
      return;
    }
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(KV_STORE)) {
        db.createObjectStore(KV_STORE);
      }
      if (!db.objectStoreNames.contains(MESSAGES_STORE)) {
        db.createObjectStore(MESSAGES_STORE, { keyPath: 'sessionId' });
      }
    };
    req.onblocked = () => {
      reject(new Error('IndexedDB bị chặn bởi tab khác. Vui lòng đóng các tab cũ và tải lại.'));
    };
    req.onerror = () => {
      reject(req.error || new Error('Không thể mở IndexedDB.'));
    };
    req.onsuccess = () => {
      const db = req.result;
      db.onversionchange = () => {
        db.close();
        dbInstance = null;
      };
      resolve(db);
    };
  });
}

function readAllFromStore<T>(db: IDBDatabase, storeName: string): Promise<Array<{ key: IDBValidKey; value: T }>> {
  return new Promise((resolve, reject) => {
    const tx = db.transaction(storeName, 'readonly');
    const store = tx.objectStore(storeName);
    const items: Array<{ key: IDBValidKey; value: T }> = [];
    const cursorReq = store.openCursor();
    cursorReq.onerror = () => reject(cursorReq.error || new Error(`Lỗi đọc ${storeName}`));
    cursorReq.onsuccess = () => {
      const cursor = cursorReq.result;
      if (!cursor) {
        resolve(items);
        return;
      }
      items.push({ key: cursor.key, value: cursor.value as T });
      cursor.continue();
    };
  });
}

async function migrateFromLocalStorageIfNeeded(db: IDBDatabase): Promise<void> {
  if (kvCache.get(MIGRATION_KEY) === 'true') return;
  if (typeof window === 'undefined' || typeof window.localStorage === 'undefined') {
    await putKvInDb(db, MIGRATION_KEY, 'true');
    kvCache.set(MIGRATION_KEY, 'true');
    return;
  }

  const ls = window.localStorage;
  const kvEntries: Array<[string, string]> = [];
  const guestPrefix = 'dayo_account:local-guest:';
  const legacyEntries = new Map<string, string>();
  for (const prefix of ['', guestPrefix]) {
    for (let index = 0; index < ls.length; index++) {
      const storedKey = ls.key(index);
      if (!storedKey?.startsWith(prefix)) continue;
      const key = storedKey.slice(prefix.length);
      if (key !== 'rp_theme' && !key.startsWith('dayo_')) continue;
      const value = ls.getItem(storedKey);
      if (value !== null) legacyEntries.set(key, value);
    }
  }
  for (const [key, value] of legacyEntries) {
    if (key !== 'dayo_guest_messages' && !kvCache.has(key)) kvEntries.push([key, value]);
  }

  const sessionMessagesEntries: Array<{ sessionId: string; messages: unknown[] }> = [];
  const rawGuestMessages = legacyEntries.get('dayo_guest_messages');
  if (rawGuestMessages) {
    try {
      const parsed = JSON.parse(rawGuestMessages);
      if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
        for (const [sessionId, msgs] of Object.entries(parsed)) {
          if (sessionId && !messagesCache.has(sessionId) && Array.isArray(msgs)) {
            sessionMessagesEntries.push({ sessionId, messages: msgs });
          }
        }
      }
    } catch {
      // Ignore corrupt legacy JSON
    }
  }

  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction([KV_STORE, MESSAGES_STORE], 'readwrite');
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error || new Error('Lỗi di trú dữ liệu sang IndexedDB.'));
    tx.onabort = () => reject(tx.error || new Error('Giao dịch di trú dữ liệu bị hủy.'));

    const kvStore = tx.objectStore(KV_STORE);
    for (const [k, v] of kvEntries) {
      kvStore.put(v, k);
    }
    kvStore.put('true', MIGRATION_KEY);

    const msgStore = tx.objectStore(MESSAGES_STORE);
    for (const entry of sessionMessagesEntries) {
      msgStore.put(entry);
    }
  });

  for (const [k, v] of kvEntries) {
    kvCache.set(k, v);
  }
  kvCache.set(MIGRATION_KEY, 'true');
  for (const entry of sessionMessagesEntries) {
    messagesCache.set(entry.sessionId, entry.messages);
  }
}

function putKvInDb(db: IDBDatabase, key: string, value: string): Promise<void> {
  return new Promise((resolve, reject) => {
    const tx = db.transaction(KV_STORE, 'readwrite');
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error || new Error(`Lỗi ghi khóa ${key} vào IndexedDB.`));
    tx.onabort = () => reject(tx.error || new Error(`Giao dịch ghi khóa ${key} bị hủy.`));
    tx.objectStore(KV_STORE).put(value, key);
  });
}

export async function bootstrapLocalDb(): Promise<void> {
  if (bootstrapPromise) return bootstrapPromise;
  bootstrapPromise = (async () => {
    if (typeof indexedDB === 'undefined') {
      throw new Error('Trình duyệt không hỗ trợ IndexedDB. Không thể lưu dữ liệu cục bộ.');
    }
    await acquireSingleWriterLock();
    try {
      const db = await openDatabase();
      dbInstance = db;

      const kvItems = await readAllFromStore<string>(db, KV_STORE);
      for (const item of kvItems) {
        if (typeof item.key === 'string' && typeof item.value === 'string') {
          kvCache.set(item.key, item.value);
        }
      }

      const msgItems = await readAllFromStore<{ sessionId: string; messages: unknown[] }>(db, MESSAGES_STORE);
      for (const item of msgItems) {
        if (item.value && typeof item.value.sessionId === 'string' && Array.isArray(item.value.messages)) {
          messagesCache.set(item.value.sessionId, item.value.messages);
        }
      }

      await migrateFromLocalStorageIfNeeded(db);
    } catch (err) {
      if (releaseWriterLock) {
        releaseWriterLock();
        releaseWriterLock = null;
      }
      dbInstance = null;
      bootstrapPromise = null;
      throw err;
    }
  })();
  return bootstrapPromise;
}

export function resetLocalDbForTests(): void {
  if (releaseWriterLock) {
    releaseWriterLock();
    releaseWriterLock = null;
  }
  dbInstance = null;
  bootstrapPromise = null;
  kvCache.clear();
  messagesCache.clear();
  kvQueues.clear();
  msgQueues.clear();
}

export function getHydratedItem(key: string): string | null {
  return kvCache.has(key) ? (kvCache.get(key) ?? null) : null;
}

export async function setLocalItem(key: string, value: string): Promise<void> {
  if (!dbInstance) {
    throw notifyError(new Error('IndexedDB chưa được khởi tạo.'));
  }
  return enqueueOp(kvQueues, key, async () => {
    try {
      await putKvInDb(dbInstance!, key, value);
      kvCache.set(key, value);
    } catch (err) {
      throw notifyError(err);
    }
  });
}

export async function removeLocalItem(key: string): Promise<void> {
  if (!dbInstance) {
    throw notifyError(new Error('IndexedDB chưa được khởi tạo.'));
  }
  return enqueueOp(kvQueues, key, async () => {
    try {
      await new Promise<void>((resolve, reject) => {
        const tx = dbInstance!.transaction(KV_STORE, 'readwrite');
        tx.oncomplete = () => resolve();
        tx.onerror = () => reject(tx.error || new Error(`Lỗi xóa khóa ${key} khỏi IndexedDB.`));
        tx.onabort = () => reject(tx.error || new Error(`Giao dịch xóa khóa ${key} bị hủy.`));
        tx.objectStore(KV_STORE).delete(key);
      });
      kvCache.delete(key);
    } catch (err) {
      throw notifyError(err);
    }
  });
}

export function getHydratedSessionMessages<T = unknown>(sessionId: string): T[] {
  const list = messagesCache.get(sessionId);
  return Array.isArray(list) ? (list as T[]) : [];
}

export function getAllHydratedSessionMessages<T = unknown>(): Record<string, T[]> {
  const out: Record<string, T[]> = {};
  for (const [sessionId, msgs] of messagesCache.entries()) {
    out[sessionId] = msgs as T[];
  }
  return out;
}

async function writeSessionMessages<T>(sessionId: string, messages: T[]): Promise<void> {
  const db = dbInstance;
  if (!db) throw notifyError(new Error('IndexedDB is unavailable.'));
  try {
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(MESSAGES_STORE, 'readwrite');
      tx.oncomplete = () => resolve();
      tx.onerror = tx.onabort = () => reject(tx.error ?? new Error('Could not save the conversation.'));
      tx.objectStore(MESSAGES_STORE).put({ sessionId, messages });
    });
    messagesCache.set(sessionId, messages);
  } catch (err) {
    throw notifyError(err);
  }
}

export function setSessionMessages<T = unknown>(sessionId: string, messages: T[]): Promise<void> {
  return enqueueOp(msgQueues, sessionId, () => writeSessionMessages(sessionId, messages));
}

export async function deleteSessionMessages(sessionId: string): Promise<void> {
  if (!dbInstance) {
    throw notifyError(new Error('IndexedDB chưa được khởi tạo.'));
  }
  return enqueueOp(msgQueues, sessionId, async () => {
    try {
      await new Promise<void>((resolve, reject) => {
        const tx = dbInstance!.transaction(MESSAGES_STORE, 'readwrite');
        tx.oncomplete = () => resolve();
        tx.onerror = () => reject(tx.error || new Error(`Lỗi xóa lịch sử phiên ${sessionId} khỏi IndexedDB.`));
        tx.onabort = () => reject(tx.error || new Error(`Giao dịch xóa lịch sử phiên ${sessionId} bị hủy.`));
        tx.objectStore(MESSAGES_STORE).delete(sessionId);
      });
      messagesCache.delete(sessionId);
    } catch (err) {
      throw notifyError(err);
    }
  });
}

export const workspaceStorage = {
  getItem: getHydratedItem,
  setItem(key: string, value: string): void {
    void setLocalItem(key, value).catch(() => {});
  },
  removeItem(key: string): void {
    void removeLocalItem(key).catch(() => {});
  },
};

export async function persistWorkspaceMessages<T extends { id: string; role: string }>(
  histories: Record<string, T[]>,
  generatingSessionId: string | null = null,
): Promise<void> {
  const writes: Promise<void>[] = [];
  const storedIds = new Set([...messagesCache.keys(), ...msgQueues.keys()]);
  for (const sessionId of storedIds) {
    if (!Object.hasOwn(histories, sessionId)) writes.push(deleteSessionMessages(sessionId));
  }
  for (const [sessionId, messages] of Object.entries(histories)) {
    writes.push(enqueueOp(msgQueues, sessionId, async () => {
      const previous = getHydratedSessionMessages<T>(sessionId);
      let durableMessages = messages;
      if (sessionId === generatingSessionId) {
        const previousById = new Map(previous.map((message) => [message.id, message]));
        durableMessages = messages.flatMap((message) => {
          if (message.role !== 'model') return [message];
          const saved = previousById.get(message.id);
          return saved ? [saved] : [];
        });
      }
      if (messagesCache.has(sessionId) && previous.length === durableMessages.length
        && previous.every((message, index) => message === durableMessages[index])) return;
      await writeSessionMessages(sessionId, durableMessages);
    }));
  }
  await Promise.allSettled(writes);
}
