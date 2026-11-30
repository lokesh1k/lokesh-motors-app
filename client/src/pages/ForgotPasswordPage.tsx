import React, { useState } from 'react';
import { ArrowLeft, KeyRound } from 'lucide-react';
import { apiRequest } from '../lib/api';

export function ForgotPasswordPage({ onBackToLogin }: { onBackToLogin: () => void }) {
  const [username, setUsername] = useState('');
  const [tokenOrRecoveryKey, setTokenOrRecoveryKey] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [statusMsg, setStatusMsg] = useState('');
  const [error, setError] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const handleRequestEmail = async () => {
    setError('');
    setStatusMsg('');
    if (!username.trim()) {
      setError('Enter your username or email first');
      return;
    }
    try {
      const res = await apiRequest<{ message: string }>('/api/auth/request-password-reset', {
        method: 'POST',
        body: JSON.stringify({ username }),
      });
      setStatusMsg(res.message);
    } catch (err: unknown) {
      setError((err as Error).message || 'Could not process reset request');
    }
  };

  const handleReset = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setStatusMsg('');

    if (newPassword.length < 8) {
      setError('New password must be at least 8 characters');
      return;
    }
    if (newPassword !== confirmPassword) {
      setError('Passwords do not match');
      return;
    }

    setSubmitting(true);
    try {
      const res = await apiRequest<{ message: string }>('/api/auth/reset-password', {
        method: 'POST',
        body: JSON.stringify({ username, tokenOrRecoveryKey, newPassword }),
      });
      setStatusMsg(res.message);
      setTokenOrRecoveryKey('');
      setNewPassword('');
      setConfirmPassword('');
    } catch (err: unknown) {
      setError((err as Error).message || 'Reset failed');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="min-h-screen flex items-center justify-center p-4 bg-[var(--bg-canvas)]">
      <div className="surface-card max-w-md w-full p-6 sm:p-8">
        <button
          type="button"
          onClick={onBackToLogin}
          className="inline-flex items-center gap-1.5 text-xs text-[var(--text-secondary)] hover:text-[var(--text-primary)] bg-transparent border-0 p-0 mb-4 cursor-pointer"
        >
          <ArrowLeft className="w-3.5 h-3.5" strokeWidth={1.75} />
          Back to Sign In
        </button>

        <div className="flex items-center gap-2.5 mb-2">
          <KeyRound className="w-5 h-5 text-[var(--accent)]" strokeWidth={1.75} />
          <h1 className="text-lg font-semibold m-0">Reset Password</h1>
        </div>
        <p className="text-xs text-[var(--text-secondary)] mb-5">
          Staff members can enter a one-time reset code issued by the Shop Admin. Administrators can enter their private Recovery Key.
        </p>

        {error ? (
          <div className="mb-4 p-3 rounded-lg bg-[var(--status-danger-bg)] text-[var(--status-danger)] text-sm">
            {error}
          </div>
        ) : null}
        {statusMsg ? (
          <div className="mb-4 p-3 rounded-lg bg-[var(--status-success-bg)] text-[var(--status-success)] text-sm">
            {statusMsg}
          </div>
        ) : null}

        <form onSubmit={handleReset} className="space-y-4">
          <div>
            <div className="flex items-center justify-between mb-1">
              <label className="text-xs font-medium text-[var(--text-secondary)]">
                Username or Email
              </label>
              <button
                type="button"
                onClick={handleRequestEmail}
                className="text-xs text-[var(--accent)] hover:underline bg-transparent border-0 p-0 cursor-pointer"
              >
                Send reset email
              </button>
            </div>
            <input
              type="text"
              required
              value={username}
              onChange={(e) => setUsername(e.target.value)}
              className="input-control"
            />
          </div>

          <div>
            <label className="block text-xs font-medium text-[var(--text-secondary)] mb-1">
              Reset Code or Admin Recovery Key
            </label>
            <input
              type="text"
              required
              value={tokenOrRecoveryKey}
              onChange={(e) => setTokenOrRecoveryKey(e.target.value)}
              className="input-control font-mono-num"
            />
          </div>

          <div>
            <label className="block text-xs font-medium text-[var(--text-secondary)] mb-1">
              New Password (min 8 characters)
            </label>
            <input
              type="password"
              required
              minLength={8}
              value={newPassword}
              onChange={(e) => setNewPassword(e.target.value)}
              className="input-control"
            />
          </div>

          <div>
            <label className="block text-xs font-medium text-[var(--text-secondary)] mb-1">
              Confirm New Password
            </label>
            <input
              type="password"
              required
              minLength={8}
              value={confirmPassword}
              onChange={(e) => setConfirmPassword(e.target.value)}
              className="input-control"
            />
          </div>

          <button type="submit" disabled={submitting} className="btn-primary w-full">
            {submitting ? 'Resetting...' : 'Reset Password'}
          </button>
        </form>
      </div>
    </div>
  );
}
