export interface AccessAccount {
  username: string;
  passwordHash: string; // Plaintext hoặc base64 đơn giản cho app nội bộ
  role: 'admin' | 'user';
  createdAt: number;
  note?: string;
}

export interface AccessSession {
  username: string;
  role: 'admin' | 'user';
  token: string;
  loginAt: number;
}

const STORAGE_ACCOUNTS_KEY = 'dayo_authorized_accounts_v1';
const STORAGE_SESSION_KEY = 'dayo_auth_access_session_v1';

// Tài khoản Admin mặc định do bạn cấp
const DEFAULT_ADMIN_ACCOUNT: AccessAccount = {
  username: 'admin',
  passwordHash: 'hihihi',
  role: 'admin',
  createdAt: Date.now(),
  note: 'Tài khoản Quản trị viên chính',
};

export function getAuthorizedAccounts(): AccessAccount[] {
  if (typeof window === 'undefined') return [DEFAULT_ADMIN_ACCOUNT];
  try {
    const raw = localStorage.getItem(STORAGE_ACCOUNTS_KEY);
    if (raw) {
      const list = JSON.parse(raw);
      if (Array.isArray(list) && list.length > 0) {
        // Đảm bảo luôn có admin
        if (!list.some((a) => a.username.toLowerCase() === 'admin')) {
          list.unshift(DEFAULT_ADMIN_ACCOUNT);
        }
        return list;
      }
    }
  } catch {}
  // Mặc định lưu tài khoản admin ban đầu
  const initial = [DEFAULT_ADMIN_ACCOUNT];
  saveAuthorizedAccounts(initial);
  return initial;
}

export function saveAuthorizedAccounts(accounts: AccessAccount[]): void {
  if (typeof window === 'undefined') return;
  try {
    localStorage.setItem(STORAGE_ACCOUNTS_KEY, JSON.stringify(accounts));
  } catch {}
}

export function verifyAppLogin(usernameInput: string, passwordInput: string): {
  success: boolean;
  session?: AccessSession;
  error?: string;
} {
  const username = usernameInput.trim();
  const password = passwordInput.trim();

  if (!username) {
    return { success: false, error: 'Vui lòng nhập tên tài khoản.' };
  }
  if (!password) {
    return { success: false, error: 'Vui lòng nhập mật khẩu.' };
  }

  const accounts = getAuthorizedAccounts();
  const found = accounts.find(
    (a) => a.username.toLowerCase() === username.toLowerCase()
  );

  if (!found) {
    return { success: false, error: 'Tài khoản không tồn tại hoặc chưa được cấp quyền.' };
  }

  if (found.passwordHash !== password) {
    return { success: false, error: 'Mật khẩu không chính xác. Vui lòng thử lại.' };
  }

  const session: AccessSession = {
    username: found.username,
    role: found.role,
    token: 'tok_' + Math.random().toString(36).substring(2) + Date.now().toString(36),
    loginAt: Date.now(),
  };

  saveCurrentSession(session);
  return { success: true, session };
}

export function getCurrentSession(): AccessSession | null {
  if (typeof window === 'undefined') return null;
  // Tự động bypass đăng nhập khi chạy ở port 3005 hoặc chế độ nodb để test AI trực tiếp
  if (window.location.port === '3005' || window.location.search.includes('nodb')) {
    return {
      username: 'Tester (Local 3005)',
      role: 'admin',
      token: 'tok_local_test_3005',
      loginAt: Date.now(),
    };
  }
  try {
    const raw = localStorage.getItem(STORAGE_SESSION_KEY);
    if (!raw) return null;
    const session = JSON.parse(raw);
    if (session && session.username && session.token) {
      return session;
    }
  } catch {}
  return null;
}

export function saveCurrentSession(session: AccessSession): void {
  if (typeof window === 'undefined') return;
  try {
    localStorage.setItem(STORAGE_SESSION_KEY, JSON.stringify(session));
  } catch {}
}

export function clearCurrentSession(): void {
  if (typeof window === 'undefined') return;
  try {
    localStorage.removeItem(STORAGE_SESSION_KEY);
  } catch {}
}

export function createAuthorizedAccount(
  usernameInput: string,
  passwordInput: string,
  role: 'admin' | 'user' = 'user',
  note: string = ''
): { success: boolean; error?: string } {
  const username = usernameInput.trim();
  const password = passwordInput.trim();

  if (!username || username.length < 3) {
    return { success: false, error: 'Tên tài khoản phải từ 3 ký tự trở lên.' };
  }
  if (!password || password.length < 4) {
    return { success: false, error: 'Mật khẩu phải từ 4 ký tự trở lên.' };
  }

  const accounts = getAuthorizedAccounts();
  if (accounts.some((a) => a.username.toLowerCase() === username.toLowerCase())) {
    return { success: false, error: `Tài khoản "${username}" đã tồn tại.` };
  }

  const newAccount: AccessAccount = {
    username,
    passwordHash: password,
    role,
    createdAt: Date.now(),
    note: note.trim() || undefined,
  };

  accounts.push(newAccount);
  saveAuthorizedAccounts(accounts);
  return { success: true };
}

export function updateAccountPassword(
  username: string,
  newPasswordInput: string
): { success: boolean; error?: string } {
  const newPassword = newPasswordInput.trim();
  if (!newPassword || newPassword.length < 4) {
    return { success: false, error: 'Mật khẩu mới phải từ 4 ký tự trở lên.' };
  }

  const accounts = getAuthorizedAccounts();
  const index = accounts.findIndex(
    (a) => a.username.toLowerCase() === username.toLowerCase()
  );
  if (index === -1) {
    return { success: false, error: 'Tài khoản không tồn tại.' };
  }

  accounts[index].passwordHash = newPassword;
  saveAuthorizedAccounts(accounts);
  return { success: true };
}

export function deleteAuthorizedAccount(username: string): {
  success: boolean;
  error?: string;
} {
  if (username.toLowerCase() === 'admin') {
    return { success: false, error: 'Không thể xóa tài khoản Quản trị viên chính (admin).' };
  }

  let accounts = getAuthorizedAccounts();
  accounts = accounts.filter((a) => a.username.toLowerCase() !== username.toLowerCase());
  saveAuthorizedAccounts(accounts);
  return { success: true };
}
