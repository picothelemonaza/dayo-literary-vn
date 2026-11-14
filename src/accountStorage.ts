// Legacy unscoped dayo_* entries are deliberately left untouched. Migration must
// explicitly select their verified owner; never adopt them on first sign-in.
let activeUid: string | null = null;

export function setAccountStorageScope(uid: string | null): void {
  activeUid = uid || null;
}

function storageKey(key: string): string | null {
  if (!key.startsWith('dayo_')) return key;
  return activeUid ? `dayo_account:${encodeURIComponent(activeUid)}:${key}` : null;
}

export const accountStorage = {
  getItem(key: string): string | null {
    const scoped = storageKey(key);
    return scoped === null ? null : window.localStorage.getItem(scoped);
  },
  setItem(key: string, value: string): void {
    const scoped = storageKey(key);
    if (scoped !== null) window.localStorage.setItem(scoped, value);
  },
  removeItem(key: string): void {
    const scoped = storageKey(key);
    if (scoped !== null) window.localStorage.removeItem(scoped);
  },
};

// Bound workspaces cannot write into another account after an async continuation.
export function createAccountStorage(uid: string): typeof accountStorage {
  return {
    getItem: (key) => activeUid === uid ? accountStorage.getItem(key) : null,
    setItem: (key, value) => { if (activeUid === uid) accountStorage.setItem(key, value); },
    removeItem: (key) => { if (activeUid === uid) accountStorage.removeItem(key); },
  };
}
