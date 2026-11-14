import crypto from 'crypto';
import type { Request, Response, NextFunction } from 'express';
import { readFirebaseSession, sendFirebaseAuthError, type FirebaseSession } from './firebaseAccountRoutes.js';

/**
 * Xác thực cấp quyền truy cập app.
 *
 * Tài khoản do chủ app cấp qua biến môi trường, KHÔNG hard-code trong bundle:
 *   DAYO_ACCOUNTS="user1:hash1,user2:hash2"
 *   DAYO_SESSION_SECRET="chuoi-ngau-nhien-dai"
 *
 * Sinh hash cho một mật khẩu:  node -e "console.log(require('crypto').createHash('sha256').update('matkhau').digest('hex'))"
 *
 * Session là token ký HMAC-SHA256, đặt trong cookie HttpOnly. Server không lưu
 * phiên nên hoạt động được trên Vercel serverless (filesystem chỉ đọc) nhưng
 * vẫn thu hồi được bằng cách đổi DAYO_SESSION_SECRET.
 */

export interface AccessSession {
  username: string;
  role: 'admin' | 'user';
  token: string;
  loginAt: number;
}

const COOKIE_NAME = 'dayo_access';
const SESSION_TTL_MS = 7 * 24 * 60 * 60 * 1000;
const MAX_ATTEMPTS = 8;
const ATTEMPT_WINDOW_MS = 10 * 60 * 1000;

function sessionSecret(): string {
  const secret = (process.env.DAYO_SESSION_SECRET || '').trim();
  if (secret) return secret;
  // Không có secret thì từ chối tạo phiên thay vì dùng giá trị đoán được.
  return '';
}

function sha256(value: string): string {
  return crypto.createHash('sha256').update(value, 'utf8').digest('hex');
}

/** So sánh chuỗi theo thời gian hằng số, tránh rò rỉ qua timing. */
function safeEqual(a: string, b: string): boolean {
  const bufA = Buffer.from(a, 'utf8');
  const bufB = Buffer.from(b, 'utf8');
  if (bufA.length !== bufB.length) return false;
  return crypto.timingSafeEqual(bufA, bufB);
}

export interface AccountRecord {
  username: string;
  passwordHash: string;
  role: 'admin' | 'user';
}

/**
 * Đọc danh sách tài khoản đã cấp. Chấp nhận:
 *  - DAYO_ACCOUNTS="user:hash,user2:hash2"  (hash sha256 hex hoặc mật khẩu thô)
 *  - DAYO_USERNAME + DAYO_PASSWORD          (một tài khoản admin duy nhất)
 */
export function getIssuedAccounts(): AccountRecord[] {
  const records: AccountRecord[] = [];
  const raw = (process.env.DAYO_ACCOUNTS || '').trim();

  if (raw) {
    for (const entry of raw.split(',')) {
      const trimmed = entry.trim();
      if (!trimmed) continue;
      const sep = trimmed.indexOf(':');
      if (sep <= 0) continue;
      const username = trimmed.slice(0, sep).trim();
      const secret = trimmed.slice(sep + 1).trim();
      if (!username || !secret) continue;
      records.push({
        username,
        // 64 ký tự hex được coi là hash sẵn; còn lại băm tại chỗ.
        passwordHash: /^[a-f0-9]{64}$/i.test(secret) ? secret.toLowerCase() : sha256(secret),
        role: username.toLowerCase() === 'admin' ? 'admin' : 'user',
      });
    }
  }

  if (records.length === 0) {
    const username = (process.env.DAYO_USERNAME || '').trim();
    const password = (process.env.DAYO_PASSWORD || '').trim();
    if (username && password) {
      records.push({ username, passwordHash: sha256(password), role: 'admin' });
    }
  }

  return records;
}

export function isAuthConfigured(): boolean {
  return getIssuedAccounts().length > 0 && Boolean(sessionSecret());
}

function signPayload(payload: string): string {
  return crypto.createHmac('sha256', sessionSecret()).update(payload).digest('base64url');
}

function createToken(username: string, role: string): string {
  const payload = Buffer.from(
    JSON.stringify({ u: username, r: role, t: Date.now() }),
    'utf8'
  ).toString('base64url');
  return `${payload}.${signPayload(payload)}`;
}

/** Trả về phiên hợp lệ nếu token còn hạn và chữ ký đúng. */
export function verifyToken(token: string | undefined | null): AccessSession | null {
  if (!token || !sessionSecret()) return null;
  const sep = token.indexOf('.');
  if (sep <= 0) return null;

  const payload = token.slice(0, sep);
  const signature = token.slice(sep + 1);
  if (!safeEqual(signature, signPayload(payload))) return null;

  try {
    const parsed = JSON.parse(Buffer.from(payload, 'base64url').toString('utf8'));
    const loginAt = Number(parsed?.t);
    if (!parsed?.u || !Number.isFinite(loginAt)) return null;
    if (Date.now() - loginAt > SESSION_TTL_MS) return null;
    const account = getIssuedAccounts().find((a) => a.username === parsed.u);
    if (!account || account.role !== parsed.r) return null;
    return {
      username: String(parsed.u),
      role: parsed.r === 'admin' ? 'admin' : 'user',
      token,
      loginAt,
    };
  } catch {
    return null;
  }
}

function readCookie(req: Request, name: string): string | undefined {
  const header = req.headers.cookie;
  if (!header) return undefined;
  for (const part of header.split(';')) {
    const idx = part.indexOf('=');
    if (idx < 0) continue;
    if (part.slice(0, idx).trim() === name) {
      try {
        return decodeURIComponent(part.slice(idx + 1).trim());
      } catch {
        return undefined;
      }
    }
  }
  return undefined;
}

function cookieOptions(req: Request) {
  const secure =
    req.secure ||
    (req.headers['x-forwarded-proto'] || '').toString().split(',')[0].trim() === 'https';
  return {
    httpOnly: true,
    sameSite: 'lax' as const,
    secure,
    path: '/',
    maxAge: SESSION_TTL_MS,
  };
}

export async function sessionFromRequest(req: Request): Promise<FirebaseSession> {
  return readFirebaseSession(req);
}

// Giới hạn số lần đăng nhập sai theo IP, trong bộ nhớ tiến trình.
const attempts = new Map<string, { count: number; firstAt: number }>();

function clientIp(req: Request): string {
  const forwarded = (req.headers['x-forwarded-for'] || '').toString().split(',')[0].trim();
  return forwarded || req.ip || 'unknown';
}

function tooManyAttempts(ip: string): boolean {
  const record = attempts.get(ip);
  if (!record) return false;
  if (Date.now() - record.firstAt > ATTEMPT_WINDOW_MS) {
    attempts.delete(ip);
    return false;
  }
  return record.count >= MAX_ATTEMPTS;
}

function noteFailure(ip: string): void {
  const record = attempts.get(ip);
  if (!record || Date.now() - record.firstAt > ATTEMPT_WINDOW_MS) {
    attempts.set(ip, { count: 1, firstAt: Date.now() });
    return;
  }
  record.count += 1;
}

export interface LoginResult {
  ok: boolean;
  status: number;
  error?: string;
  session?: AccessSession;
}

export function attemptLogin(
  req: Request,
  usernameInput: unknown,
  passwordInput: unknown
): LoginResult {
  if (!isAuthConfigured()) {
    return {
      ok: false,
      status: 503,
      error: 'Máy chủ chưa được cấu hình tài khoản truy cập.',
    };
  }

  const ip = clientIp(req);
  if (tooManyAttempts(ip)) {
    return {
      ok: false,
      status: 429,
      error: 'Nhập sai quá nhiều lần. Vui lòng thử lại sau 10 phút.',
    };
  }

  const username = typeof usernameInput === 'string' ? usernameInput.trim() : '';
  const password = typeof passwordInput === 'string' ? passwordInput : '';

  if (!username || !password) {
    noteFailure(ip);
    return { ok: false, status: 400, error: 'Vui lòng nhập đầy đủ tài khoản và mật khẩu.' };
  }

  const account = getIssuedAccounts().find(
    (a) => a.username.toLowerCase() === username.toLowerCase()
  );

  // Luôn so sánh hash kể cả khi không tìm thấy tài khoản, để thời gian phản hồi
  // không tiết lộ tài khoản nào tồn tại.
  const candidateHash = sha256(password);
  const matched = account ? safeEqual(account.passwordHash, candidateHash) : false;

  if (!account || !matched) {
    noteFailure(ip);
    return {
      ok: false,
      status: 401,
      error: 'Tài khoản hoặc mật khẩu không chính xác.',
    };
  }

  attempts.delete(ip);

  const token = createToken(account.username, account.role);
  return {
    ok: true,
    status: 200,
    session: {
      username: account.username,
      role: account.role,
      token,
      loginAt: Date.now(),
    },
  };
}

export function setSessionCookie(req: Request, res: Response, token: string): void {
  res.cookie(COOKIE_NAME, token, cookieOptions(req));
}

export function clearSessionCookie(req: Request, res: Response): void {
  res.clearCookie(COOKIE_NAME, { path: '/' });
  res.clearCookie('dayo_fb_session', { path: '/' });
}

/** Chặn mọi endpoint cần quyền truy cập khi chưa có phiên hợp lệ. */
export async function requireSession(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    res.locals.session = await sessionFromRequest(req);
    next();
  } catch (error) {
    sendFirebaseAuthError(res, error);
  }
}

/** Endpoint quản trị (đổi mã đồng bộ...) chỉ dành cho tài khoản admin. */
export async function requireAdmin(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const session = await sessionFromRequest(req);
    if (session.role !== 'admin') {
      res.status(403).json({ error: 'Administrator access is required.', code: 'FORBIDDEN' });
      return;
    }
    res.locals.session = session;
    next();
  } catch (error) {
    sendFirebaseAuthError(res, error);
  }
}
