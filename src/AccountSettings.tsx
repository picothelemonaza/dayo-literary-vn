import React, { useState } from 'react';
import { logoutSession } from './accessControl';

interface AccountSettingsProps {
  username: string;
  isAdmin: boolean;
  onUsernameChanged: (name: string) => void;
}

type Status = { type: 'idle' } | { type: 'error'; message: string } | { type: 'success'; message: string };

const IDLE: Status = { type: 'idle' };

async function postJson(url: string, body: Record<string, unknown>): Promise<Status> {
  try {
    const res = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
      credentials: 'same-origin',
      body: JSON.stringify(body),
    });

    let data: { error?: string; message?: string } | null = null;
    try {
      data = (await res.json()) as { error?: string; message?: string };
    } catch {
      data = null;
    }

    if (!res.ok) {
      return { type: 'error', message: data?.error || `Request failed (${res.status}).` };
    }
    return { type: 'success', message: data?.message || 'Saved.' };
  } catch {
    return { type: 'error', message: 'Cannot reach the server.' };
  }
}

interface FieldProps {
  id: string;
  label: string;
  value: string;
  onChange: (value: string) => void;
  type?: 'text' | 'password';
  autoComplete?: string;
  disabled?: boolean;
}

const Field: React.FC<FieldProps> = ({
  id,
  label,
  value,
  onChange,
  type = 'text',
  autoComplete,
  disabled,
}) => (
  <div className="space-y-1">
    <label htmlFor={id} className="block text-xs font-semibold text-[#8C4F6B] dark:text-[#F4C2D7]">
      {label}
    </label>
    <input
      id={id}
      type={type}
      value={value}
      autoComplete={autoComplete}
      disabled={disabled}
      onChange={(e) => onChange(e.target.value)}
      className="w-full px-3 py-2 rounded-xl bg-[#FFF5F9] dark:bg-[#1E1119] border border-[#F5C6DA] dark:border-[#523042] text-sm text-[#5C3A47] dark:text-white focus:outline-none focus:border-[#C96990] dark:focus:border-[#F2A7C6] disabled:opacity-60 transition-colors"
    />
  </div>
);

const StatusLine: React.FC<{ status: Status }> = ({ status }) => {
  if (status.type === 'idle') return null;
  const isError = status.type === 'error';
  return (
    <p
      role="alert"
      className={`text-xs font-medium ${
        isError ? 'text-rose-600 dark:text-rose-300' : 'text-emerald-600 dark:text-emerald-300'
      }`}
    >
      {status.message}
    </p>
  );
};

function SubmitButton({
  label,
  busy,
  disabled,
}: {
  label: string;
  busy: boolean;
  disabled?: boolean;
}) {
  return (
    <button
      type="submit"
      disabled={busy || disabled}
      className="px-4 py-2 rounded-xl text-sm font-semibold bg-gradient-to-r from-[#F9BDD7] to-[#F5ACC9] dark:from-[#8C3B65] dark:to-[#6C2B4E] text-[#5C3244] dark:text-white border border-[#F2A7C6] dark:border-[#8E3B66] hover:from-[#F5ACC9] hover:to-[#E58BB1] disabled:opacity-50 disabled:cursor-not-allowed transition-colors"
    >
      {busy ? 'Saving...' : label}
    </button>
  );
}

export const AccountSettings: React.FC<AccountSettingsProps> = ({
  username,
  isAdmin,
  onUsernameChanged,
}) => {
  const [newUsername, setNewUsername] = useState('');
  const [usernamePassword, setUsernamePassword] = useState('');
  const [usernameStatus, setUsernameStatus] = useState<Status>(IDLE);
  const [usernameBusy, setUsernameBusy] = useState(false);

  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [passwordStatus, setPasswordStatus] = useState<Status>(IDLE);
  const [passwordBusy, setPasswordBusy] = useState(false);

  const [createdUsername, setCreatedUsername] = useState('');
  const [createdPassword, setCreatedPassword] = useState('');
  const [createStatus, setCreateStatus] = useState<Status>(IDLE);
  const [createBusy, setCreateBusy] = useState(false);

  const handleUsernameSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (usernameBusy) return;

    const nextUsername = newUsername.trim();
    if (!nextUsername) {
      setUsernameStatus({ type: 'error', message: 'Enter a new username.' });
      return;
    }
    if (nextUsername === username) {
      setUsernameStatus({ type: 'error', message: 'That is already your username.' });
      return;
    }
    if (!usernamePassword) {
      setUsernameStatus({ type: 'error', message: 'Current password is required.' });
      return;
    }

    setUsernameBusy(true);
    setUsernameStatus(IDLE);
    const result = await postJson('/api/auth/change-username', {
      username: nextUsername,
      password: usernamePassword,
    });
    setUsernameBusy(false);

    if (result.type === 'success') {
      setNewUsername('');
      setUsernamePassword('');
      onUsernameChanged(nextUsername);
      setUsernameStatus({ type: 'success', message: result.message });
    } else {
      setUsernameStatus(result);
    }
  };

  const handlePasswordSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (passwordBusy) return;

    if (!currentPassword) {
      setPasswordStatus({ type: 'error', message: 'Current password is required.' });
      return;
    }
    if (!newPassword.length) {
      setPasswordStatus({ type: 'error', message: 'New password is required.' });
      return;
    }
    if (newPassword !== confirmPassword) {
      setPasswordStatus({ type: 'error', message: 'Passwords do not match.' });
      return;
    }

    setPasswordBusy(true);
    setPasswordStatus(IDLE);
    const result = await postJson('/api/auth/change-password', {
      currentPassword,
      newPassword,
    });
    setPasswordBusy(false);

    if (result.type === 'success') {
      setCurrentPassword('');
      setNewPassword('');
      setConfirmPassword('');
      try {
        await logoutSession();
        window.location.reload();
      } catch (error) {
        setPasswordStatus({ type: 'error', message: String(error) });
      }
    } else {
      setPasswordStatus(result);
    }
  };

  const handleCreateSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (createBusy) return;

    const accountName = createdUsername.trim();
    if (!accountName) {
      setCreateStatus({ type: 'error', message: 'Enter a username.' });
      return;
    }
    if (!createdPassword.length) {
      setCreateStatus({ type: 'error', message: 'Password is required.' });
      return;
    }

    setCreateBusy(true);
    setCreateStatus(IDLE);
    const result = await postJson('/api/admin/accounts', {
      username: accountName,
      password: createdPassword,
    });
    setCreateBusy(false);

    if (result.type === 'success') {
      setCreatedUsername('');
      setCreatedPassword('');
      setCreateStatus({ type: 'success', message: result.message });
    } else {
      setCreateStatus(result);
    }
  };

  const clearOn = (setter: React.Dispatch<React.SetStateAction<Status>>) => () => {
    setter((prev) => (prev.type === 'idle' ? prev : IDLE));
  };

  return (
    <div className="space-y-6 text-[#5C3A47] dark:text-[#FCEBF2]">
      <form onSubmit={handleUsernameSubmit} className="space-y-3" noValidate>
        <div className="flex items-center justify-between gap-3">
          <h3 className="text-sm font-bold text-[#5C3244] dark:text-white">Username</h3>
          <span className="text-xs text-[#9E6B80] dark:text-[#C79EB0]">Signed in as {username}</span>
        </div>
        <Field
          id="account-new-username"
          label="New username"
          value={newUsername}
          onChange={(v) => {
            setNewUsername(v);
            clearOn(setUsernameStatus)();
          }}
          autoComplete="username"
          disabled={usernameBusy}
        />
        <Field
          id="account-username-password"
          label="Current password"
          type="password"
          value={usernamePassword}
          onChange={(v) => {
            setUsernamePassword(v);
            clearOn(setUsernameStatus)();
          }}
          autoComplete="current-password"
          disabled={usernameBusy}
        />
        <StatusLine status={usernameStatus} />
        <SubmitButton label="Update username" busy={usernameBusy} />
      </form>

      <form
        onSubmit={handlePasswordSubmit}
        className="space-y-3 pt-6 border-t border-[#F5C6DA] dark:border-[#523042]"
        noValidate
      >
        <h3 className="text-sm font-bold text-[#5C3244] dark:text-white">Password</h3>
        <Field
          id="account-current-password"
          label="Current password"
          type="password"
          value={currentPassword}
          onChange={(v) => {
            setCurrentPassword(v);
            clearOn(setPasswordStatus)();
          }}
          autoComplete="current-password"
          disabled={passwordBusy}
        />
        <Field
          id="account-new-password"
          label="New password"
          type="password"
          value={newPassword}
          onChange={(v) => {
            setNewPassword(v);
            clearOn(setPasswordStatus)();
          }}
          autoComplete="new-password"
          disabled={passwordBusy}
        />
        <Field
          id="account-confirm-password"
          label="Confirm new password"
          type="password"
          value={confirmPassword}
          onChange={(v) => {
            setConfirmPassword(v);
            clearOn(setPasswordStatus)();
          }}
          autoComplete="new-password"
          disabled={passwordBusy}
        />
        <StatusLine status={passwordStatus} />
        <SubmitButton label="Update password" busy={passwordBusy} />
      </form>

      {isAdmin && (
        <form
          onSubmit={handleCreateSubmit}
          className="space-y-3 pt-6 border-t border-[#F5C6DA] dark:border-[#523042]"
          noValidate
        >
          <h3 className="text-sm font-bold text-[#5C3244] dark:text-white">Create account</h3>
          <Field
            id="admin-account-username"
            label="Username"
            value={createdUsername}
            onChange={(v) => {
              setCreatedUsername(v);
              clearOn(setCreateStatus)();
            }}
            autoComplete="off"
            disabled={createBusy}
          />
          <Field
            id="admin-account-password"
            label="Password"
            type="password"
            value={createdPassword}
            onChange={(v) => {
              setCreatedPassword(v);
              clearOn(setCreateStatus)();
            }}
            autoComplete="new-password"
            disabled={createBusy}
          />
          <StatusLine status={createStatus} />
          <SubmitButton label="Create account" busy={createBusy} />
        </form>
      )}
    </div>
  );
};

export default AccountSettings;
