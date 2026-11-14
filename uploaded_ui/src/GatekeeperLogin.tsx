import React, { useState } from 'react';
import {
  Lock,
  Unlock,
  KeyRound,
  Eye,
  EyeOff,
  Sparkles,
  Sun,
  Moon,
  AlertCircle,
  ShieldCheck,
  CheckCircle2,
} from 'lucide-react';
import { loginWithPassword, AccessSession } from './accessControl';

interface GatekeeperLoginProps {
  onLoginSuccess: (session: AccessSession) => void;
  isDarkTheme: boolean;
  onToggleTheme: () => void;
}

export const GatekeeperLogin: React.FC<GatekeeperLoginProps> = ({
  onLoginSuccess,
  isDarkTheme,
  onToggleTheme,
}) => {
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [isLoading, setIsLoading] = useState(false);
  const [isSuccessAnim, setIsSuccessAnim] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isLoading || isSuccessAnim) return;
    setErrorMsg(null);
    setIsLoading(true);

    // Xác thực ở server; mật khẩu không bao giờ được kiểm tra trong trình duyệt.
    const res = await loginWithPassword(username, password);
    setIsLoading(false);

    if (res.success && res.session) {
      setIsSuccessAnim(true);
      setTimeout(() => {
        onLoginSuccess(res.session!);
      }, 600);
    } else {
      setErrorMsg(res.error || 'Tài khoản hoặc mật khẩu không chính xác.');
    }
  };

  return (
    <div className="min-h-[100dvh] h-[100dvh] w-full flex flex-col items-center justify-center p-4 bg-gradient-to-b from-[#FFE8F2] via-[#FFF2F8] to-[#FFF9FC] dark:from-[#1A0E16] dark:via-[#241320] dark:to-[#160B13] text-[#5C3A47] dark:text-[#FCEBF2] transition-colors relative overflow-hidden select-none">
      {/* Background Ambience Blobs */}
      <div className="absolute top-1/4 -left-20 w-80 h-80 rounded-full bg-[#F9C6DC]/40 dark:bg-[#52293E]/30 blur-3xl pointer-events-none" />
      <div className="absolute bottom-1/4 -right-20 w-88 h-88 rounded-full bg-[#F5ACC9]/30 dark:bg-[#682F4E]/30 blur-3xl pointer-events-none" />

      {/* Top Bar Switch Theme */}
      <div className="absolute top-4 right-4 z-20">
        <button
          type="button"
          onClick={onToggleTheme}
          className="p-2.5 rounded-2xl border border-[#F5C6DA] dark:border-[#523042] bg-white/70 dark:bg-black/30 backdrop-blur-md hover:bg-white dark:hover:bg-white/10 text-[#8C4F6B] dark:text-[#F4C2D7] cursor-pointer shadow-2xs transition-all"
          title={isDarkTheme ? 'Chuyển sang nền sáng' : 'Chuyển sang nền tối'}
        >
          {isDarkTheme ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
        </button>
      </div>

      {/* Main Login Card */}
      <div className="w-full max-w-md z-10 animate-in fade-in zoom-in-95 duration-200">
        <div className="p-7 sm:p-9 rounded-3xl bg-white/90 dark:bg-[#251520]/95 backdrop-blur-xl border border-[#F5C6DA] dark:border-[#523042] shadow-2xl space-y-6">
          {/* Header & Logo */}
          <div className="flex flex-col items-center text-center space-y-2.5">
            <div className="relative">
              <div className="w-16 h-16 rounded-3xl bg-gradient-to-tr from-[#F9C6DC] to-[#F3A5C4] dark:from-[#5A2542] dark:to-[#843B63] border border-[#F2A7C6] dark:border-[#A24D7A] flex items-center justify-center text-[#5C2B40] dark:text-white shadow-lg">
                {isSuccessAnim ? (
                  <Unlock className="w-8 h-8 text-emerald-500 dark:text-emerald-300 animate-bounce" />
                ) : (
                  <Lock className="w-8 h-8 stroke-[2.2]" />
                )}
              </div>
              <div className="absolute -bottom-1 -right-1 w-6 h-6 rounded-full bg-emerald-500 text-white flex items-center justify-center text-[10px] shadow-sm">
                <ShieldCheck className="w-3.5 h-3.5" />
              </div>
            </div>

            <div className="space-y-1 pt-1">
              <h2 className="text-xl sm:text-2xl font-bold tracking-tight text-[#5C3244] dark:text-white">
                Cổng Truy Cập Dayo
              </h2>
              <p className="text-xs text-[#9E6B80] dark:text-[#C79EB0] max-w-xs leading-relaxed">
                Hệ thống bảo vệ nội bộ. Vui lòng nhập tài khoản và mật khẩu được cấp phép để mở khóa.
              </p>
            </div>
          </div>

          {/* Form */}
          <form onSubmit={handleSubmit} className="space-y-4">
            {/* Username Input */}
            <div className="space-y-1.5">
              <label className="text-xs font-semibold text-[#8C4F6B] dark:text-[#F4C2D7] block px-1">
                Tài khoản được cấp
              </label>
              <div className="relative">
                <div className="absolute inset-y-0 left-0 pl-3.5 flex items-center pointer-events-none text-[#C96990]">
                  <KeyRound className="w-4 h-4" />
                </div>
                <input
                  type="text"
                  autoFocus
                  value={username}
                  onChange={(e) => {
                    setUsername(e.target.value);
                    if (errorMsg) setErrorMsg(null);
                  }}
                  placeholder="Nhập tên tài khoản (VD: admin)"
                  className="w-full pl-10 pr-4 py-3 rounded-2xl bg-[#FFF5F9] dark:bg-[#1E1119] border border-[#F5C6DA] dark:border-[#523042] text-sm text-[#5C3A47] dark:text-white placeholder-[#C985A1] focus:outline-hidden focus:border-[#C96990] dark:focus:border-[#F2A7C6] transition-colors"
                />
              </div>
            </div>

            {/* Password Input */}
            <div className="space-y-1.5">
              <div className="flex items-center justify-between px-1">
                <label className="text-xs font-semibold text-[#8C4F6B] dark:text-[#F4C2D7]">
                  Mật khẩu
                </label>
              </div>
              <div className="relative">
                <div className="absolute inset-y-0 left-0 pl-3.5 flex items-center pointer-events-none text-[#C96990]">
                  <Lock className="w-4 h-4" />
                </div>
                <input
                  type={showPassword ? 'text' : 'password'}
                  value={password}
                  onChange={(e) => {
                    setPassword(e.target.value);
                    if (errorMsg) setErrorMsg(null);
                  }}
                  placeholder="Nhập mật khẩu truy cập"
                  className="w-full pl-10 pr-11 py-3 rounded-2xl bg-[#FFF5F9] dark:bg-[#1E1119] border border-[#F5C6DA] dark:border-[#523042] text-sm text-[#5C3A47] dark:text-white placeholder-[#C985A1] focus:outline-hidden focus:border-[#C96990] dark:focus:border-[#F2A7C6] transition-colors"
                />
                <button
                  type="button"
                  onClick={() => setShowPassword(!showPassword)}
                  className="absolute inset-y-0 right-0 pr-3.5 flex items-center text-[#A87289] hover:text-[#5C3A47] dark:hover:text-white cursor-pointer"
                  title={showPassword ? 'Ẩn mật khẩu' : 'Hiện mật khẩu'}
                >
                  {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                </button>
              </div>
            </div>

            {/* Error Message */}
            {errorMsg && (
              <div className="p-3 rounded-2xl bg-rose-50 dark:bg-rose-950/40 border border-rose-300 dark:border-rose-800 text-rose-800 dark:text-rose-200 text-xs flex items-center gap-2 animate-in fade-in duration-150">
                <AlertCircle className="w-4 h-4 shrink-0 text-rose-600 dark:text-rose-400" />
                <span className="font-medium leading-tight">{errorMsg}</span>
              </div>
            )}

            {/* Submit Button */}
            <button
              type="submit"
              disabled={isLoading || isSuccessAnim}
              className={`w-full py-3.5 px-4 rounded-2xl font-bold text-sm tracking-wide transition-all shadow-md flex items-center justify-center gap-2 cursor-pointer ${
                isSuccessAnim
                  ? 'bg-emerald-500 text-white border border-emerald-400'
                  : 'bg-gradient-to-r from-[#F9BDD7] to-[#F5ACC9] dark:from-[#8C3B65] dark:to-[#6C2B4E] hover:from-[#F5ACC9] hover:to-[#E58BB1] text-[#5C3244] dark:text-white border border-[#F2A7C6] dark:border-[#8E3B66]'
              } disabled:opacity-50`}
            >
              {isSuccessAnim ? (
                <>
                  <CheckCircle2 className="w-4 h-4" />
                  <span>Mở khóa thành công!</span>
                </>
              ) : isLoading ? (
                <span>Đang kiểm tra...</span>
              ) : (
                <>
                  <Sparkles className="w-4 h-4" />
                  <span>Mở Khóa Ứng Dụng</span>
                </>
              )}
            </button>
          </form>
        </div>

        <div className="text-center pt-4 text-[11px] text-[#A87289] dark:text-[#9A7D8C]">
          <span>Dayo Roleplay Studio &bull; Protected Cloud Environment</span>
        </div>
      </div>
    </div>
  );
};
