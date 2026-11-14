import React, { useState } from 'react';
import {
  Users,
  Plus,
  Trash2,
  Key,
  Shield,
  X,
  Check,
  AlertCircle,
  Clock,
  UserCheck,
} from 'lucide-react';
import {
  AccessAccount,
  getAuthorizedAccounts,
  createAuthorizedAccount,
  updateAccountPassword,
  deleteAuthorizedAccount,
} from './accessControl';

interface AccountManagerModalProps {
  isOpen: boolean;
  onClose: () => void;
  currentUsername: string;
}

export const AccountManagerModal: React.FC<AccountManagerModalProps> = ({
  isOpen,
  onClose,
  currentUsername,
}) => {
  const [accounts, setAccounts] = useState<AccessAccount[]>(() => getAuthorizedAccounts());
  const [newUsername, setNewUsername] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [newRole, setNewRole] = useState<'admin' | 'user'>('user');
  const [newNote, setNewNote] = useState('');
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);

  // Form đổi mật khẩu cho tài khoản hiện tại
  const [editingUsername, setEditingUsername] = useState<string | null>(null);
  const [changePasswordVal, setChangePasswordVal] = useState('');

  if (!isOpen) return null;

  const refreshList = () => {
    setAccounts(getAuthorizedAccounts());
  };

  const handleCreate = (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    setSuccessMsg(null);

    const res = createAuthorizedAccount(newUsername, newPassword, newRole, newNote);
    if (res.success) {
      setSuccessMsg(`Đã tạo tài khoản "${newUsername}" thành công!`);
      setNewUsername('');
      setNewPassword('');
      setNewNote('');
      refreshList();
      setTimeout(() => setSuccessMsg(null), 3500);
    } else {
      setErrorMsg(res.error || 'Không thể tạo tài khoản.');
    }
  };

  const handleSavePasswordChange = (username: string) => {
    setErrorMsg(null);
    const res = updateAccountPassword(username, changePasswordVal);
    if (res.success) {
      setSuccessMsg(`Đã cập nhật mật khẩu cho "${username}"!`);
      setEditingUsername(null);
      setChangePasswordVal('');
      refreshList();
      setTimeout(() => setSuccessMsg(null), 3000);
    } else {
      setErrorMsg(res.error || 'Lỗi cập nhật mật khẩu.');
    }
  };

  const handleDelete = (username: string) => {
    if (confirm(`Bạn có chắc chắn muốn xóa quyền truy cập của tài khoản "${username}" không?`)) {
      const res = deleteAuthorizedAccount(username);
      if (res.success) {
        refreshList();
      } else {
        alert(res.error || 'Không thể xóa tài khoản.');
      }
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-black/50 backdrop-blur-xs flex items-center justify-center p-3 sm:p-6 overflow-y-auto"
      onClick={onClose}
    >
      <div
        className="w-full max-w-xl bg-[#FFF9FB] dark:bg-[#251520] border border-[#F5C6DA] dark:border-[#523042] rounded-3xl shadow-2xl p-6 sm:p-7 space-y-5 my-auto max-h-[92dvh] overflow-y-auto"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="flex items-center justify-between pb-3 border-b border-[#F7D4E3] dark:border-[#4A2C3B]">
          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-2xl bg-[#FFE4EF] dark:bg-[#3D1E30] flex items-center justify-center text-[#D9779B]">
              <Users className="w-4 h-4" />
            </div>
            <div>
              <h3 className="text-base font-bold text-[#5C3A47] dark:text-white">
                Quản Lý Tài Khoản Cấp Quyền
              </h3>
              <p className="text-[11px] text-[#9E6B80] dark:text-[#C79EB0]">
                Cấp tài khoản và mật khẩu cho bạn bè để mở khóa vào app
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 text-[#A87289] hover:text-[#5C3A47] dark:hover:text-white rounded-xl hover:bg-black/5 cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Thông báo feedback */}
        {errorMsg && (
          <div className="p-3 rounded-2xl bg-rose-50 dark:bg-rose-950/40 border border-rose-300 dark:border-rose-800 text-rose-800 dark:text-rose-200 text-xs flex items-center gap-2">
            <AlertCircle className="w-4 h-4 shrink-0" />
            <span>{errorMsg}</span>
          </div>
        )}
        {successMsg && (
          <div className="p-3 rounded-2xl bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-300 dark:border-emerald-800 text-emerald-800 dark:text-emerald-200 text-xs flex items-center gap-2">
            <Check className="w-4 h-4 shrink-0 text-emerald-600 dark:text-emerald-400" />
            <span>{successMsg}</span>
          </div>
        )}

        {/* Danh sách tài khoản hiện tại */}
        <div className="space-y-2">
          <label className="text-xs font-bold text-[#8C4F6B] dark:text-[#F4C2D7] block px-1">
            Danh sách tài khoản được cấp ({accounts.length})
          </label>
          <div className="space-y-2">
            {accounts.map((acc) => {
              const isAdmin = acc.role === 'admin';
              const isCurrent = acc.username.toLowerCase() === currentUsername.toLowerCase();
              return (
                <div
                  key={acc.username}
                  className="p-3.5 rounded-2xl bg-white/80 dark:bg-[#1E1119] border border-[#F5C6DA] dark:border-[#523042] flex flex-col gap-2 transition-all shadow-2xs"
                >
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2.5 min-w-0">
                      <div className="w-8 h-8 rounded-xl bg-black/5 dark:bg-white/5 flex items-center justify-center text-[#B85D82] dark:text-[#F4B8D1] shrink-0 font-bold text-xs uppercase">
                        {acc.username.slice(0, 2)}
                      </div>
                      <div className="min-w-0">
                        <div className="flex items-center gap-2">
                          <span className="text-sm font-bold text-[#5C3A47] dark:text-white truncate">
                            {acc.username}
                          </span>
                          {isAdmin && (
                            <span className="px-2 py-0.5 rounded-lg bg-[#E58BB1] text-white text-[10px] font-bold shrink-0">
                              Chủ quyền
                            </span>
                          )}
                          {isCurrent && (
                            <span className="px-2 py-0.5 rounded-lg bg-emerald-500 text-white text-[10px] font-bold shrink-0">
                              Bạn đang đăng nhập
                            </span>
                          )}
                        </div>
                        <div className="text-[11px] text-[#9E6B80] dark:text-[#C79EB0] flex items-center gap-2">
                          <span className="font-mono">Mật khẩu: {acc.passwordHash}</span>
                          {acc.note && <span>&bull; {acc.note}</span>}
                        </div>
                      </div>
                    </div>

                    <div className="flex items-center gap-1.5 shrink-0">
                      <button
                        type="button"
                        onClick={() => {
                          setEditingUsername(editingUsername === acc.username ? null : acc.username);
                          setChangePasswordVal('');
                        }}
                        className="px-2.5 py-1.5 rounded-xl border border-[#F5C6DA] dark:border-[#523042] bg-white/70 dark:bg-white/5 hover:bg-black/5 text-[11px] font-semibold text-[#8C4F6B] dark:text-[#F4C2D7] cursor-pointer"
                        title="Đổi mật khẩu"
                      >
                        Đổi pass
                      </button>
                      {!isAdmin && (
                        <button
                          type="button"
                          onClick={() => handleDelete(acc.username)}
                          className="p-1.5 rounded-xl text-rose-500 hover:text-rose-600 hover:bg-rose-500/10 cursor-pointer"
                          title="Xóa tài khoản"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      )}
                    </div>
                  </div>

                  {/* Form đổi mật khẩu cho từng tài khoản */}
                  {editingUsername === acc.username && (
                    <div className="pt-2 border-t border-[#F5C6DA]/60 dark:border-[#523042]/60 flex items-center gap-2">
                      <input
                        type="text"
                        value={changePasswordVal}
                        onChange={(e) => setChangePasswordVal(e.target.value)}
                        placeholder={`Nhập mật khẩu mới cho ${acc.username}...`}
                        className="flex-1 px-3 py-1.5 rounded-xl bg-white dark:bg-[#281722] border border-[#F5C6DA] dark:border-[#523042] text-xs"
                      />
                      <button
                        type="button"
                        onClick={() => handleSavePasswordChange(acc.username)}
                        className="px-3 py-1.5 rounded-xl bg-[#F9BDD7] text-[#5C3244] font-semibold text-xs cursor-pointer"
                      >
                        Lưu
                      </button>
                      <button
                        type="button"
                        onClick={() => setEditingUsername(null)}
                        className="px-2 py-1.5 text-xs text-[#9E6B80] cursor-pointer"
                      >
                        Hủy
                      </button>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </div>

        {/* Form tạo tài khoản mới */}
        <form onSubmit={handleCreate} className="space-y-3 pt-3 border-t border-[#F7D4E3] dark:border-[#4A2C3B]">
          <label className="text-xs font-bold text-[#8C4F6B] dark:text-[#F4C2D7] flex items-center gap-1.5 block px-1">
            <Plus className="w-3.5 h-3.5" />
            Cấp tài khoản mới cho người khác
          </label>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
            <input
              type="text"
              value={newUsername}
              onChange={(e) => setNewUsername(e.target.value)}
              placeholder="Tên tài khoản (VD: banbe1)"
              className="px-3.5 py-2.5 rounded-2xl bg-white dark:bg-[#1E1119] border border-[#F5C6DA] dark:border-[#523042] text-xs text-[#5C3A47] dark:text-white"
            />
            <input
              type="text"
              value={newPassword}
              onChange={(e) => setNewPassword(e.target.value)}
              placeholder="Mật khẩu cấp"
              className="px-3.5 py-2.5 rounded-2xl bg-white dark:bg-[#1E1119] border border-[#F5C6DA] dark:border-[#523042] text-xs text-[#5C3A47] dark:text-white"
            />
          </div>
          <div className="flex items-center gap-2">
            <input
              type="text"
              value={newNote}
              onChange={(e) => setNewNote(e.target.value)}
              placeholder="Ghi chú người dùng (VD: Bạn thân, Đồng nghiệp...)"
              className="flex-1 px-3.5 py-2 rounded-2xl bg-white dark:bg-[#1E1119] border border-[#F5C6DA] dark:border-[#523042] text-xs"
            />
            <button
              type="submit"
              className="px-4 py-2 rounded-2xl bg-[#F9BDD7] hover:bg-[#F5ACC9] text-[#5C3244] border border-[#F2A7C6] text-xs font-semibold cursor-pointer shadow-2xs whitespace-nowrap"
            >
              Cấp tài khoản
            </button>
          </div>
        </form>

        {/* Footer */}
        <div className="flex items-center justify-end pt-3 border-t border-[#F7D4E3] dark:border-[#4A2C3B]">
          <button
            type="button"
            onClick={onClose}
            className="px-5 py-2 rounded-2xl bg-black/5 dark:bg-white/5 hover:bg-black/10 text-xs font-semibold cursor-pointer"
          >
            Đóng
          </button>
        </div>
      </div>
    </div>
  );
};
