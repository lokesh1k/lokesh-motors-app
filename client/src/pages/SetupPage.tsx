import React, { useState } from 'react';
import { Check, Copy, ShieldCheck } from 'lucide-react';
import { apiRequest } from '../lib/api';
import { useAuth } from '../context/AuthContext';
import type { AuthUser } from '../types';

export function SetupPage() {
  const { requiresSetupKey, refreshAuth, setUserDirect } = useAuth();
  const [shopName, setShopName] = useState('LOKESH MOTORS');
  const [name, setName] = useState('');
  const [username, setUsername] = useState('');
  const [mobile, setMobile] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [setupKey, setSetupKey] = useState('');
  const [error, setError] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const [recoveryKey, setRecoveryKey] = useState<string | null>(null);
  const [pendingUser, setPendingUser] = useState<AuthUser | null>(null);
  const [copied, setCopied] = useState(false);
  const [savedConfirmed, setSavedConfirmed] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');

    if (password.length < 8) {
      setError('Password must be at least 8 characters');
      return;
    }
    if (password !== confirmPassword) {
      setError('Passwords do not match');
      return;
    }

    setSubmitting(true);
    try {
      const res = await apiRequest<{ user: AuthUser; recoveryKey: string }>('/api/auth/setup', {
        method: 'POST',
        body: JSON.stringify({
          shopName,
          name,
          username,
          mobile,
          email,
          password,
          setupKey,
        }),
      });
      setRecoveryKey(res.recoveryKey);
      setPendingUser(res.user);
    } catch (err: unknown) {
      setError((err as Error).message || 'Setup failed');
    } finally {
      setSubmitting(false);
    }
  };

  const copyKey = async () => {
    if (!recoveryKey) return;
    try {
      await navigator.clipboard.writeText(recoveryKey);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      // ignore clipboard errors
    }
  };

  if (recoveryKey && pendingUser) {
    return (
      <div className="min-h-screen flex items-center justify-center p-4 bg-[var(--bg-canvas)]">
        <div className="surface-card max-w-lg w-full p-6 sm:p-8 space-y-5">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-[var(--status-success-bg)] text-[var(--status-success)] flex items-center justify-center">
              <ShieldCheck className="w-5 h-5" strokeWidth={1.75} />
            </div>
            <div>
              <h1 className="text-lg font-semibold m-0">Administrator Account Created</h1>
              <p className="text-xs text-[var(--text-secondary)] m-0">
                Save your private Admin Recovery Key below
              </p>
            </div>
          </div>

          <p className="text-sm text-[var(--text-secondary)] m-0 leading-relaxed">
            If you ever forget your administrator password, this Recovery Key is the only web-based way to reset it securely without using server terminal access. It is shown once and cannot be retrieved later.
          </p>

          <div className="surface-subtle p-4 flex items-center justify-between gap-3">
            <code className="font-mono-num text-sm sm:text-base font-semibold tracking-wider text-[var(--text-primary)] break-all">
              {recoveryKey}
            </code>
            <button type="button" onClick={copyKey} className="btn-secondary shrink-0 text-xs">
              {copied ? <Check className="w-4 h-4" strokeWidth={1.75} /> : <Copy className="w-4 h-4" strokeWidth={1.75} />}
              {copied ? 'Copied' : 'Copy'}
            </button>
          </div>

          <label className="flex items-start gap-2.5 text-sm text-[var(--text-primary)] cursor-pointer">
            <input
              type="checkbox"
              checked={savedConfirmed}
              onChange={(e) => setSavedConfirmed(e.target.checked)}
              className="mt-1 accent-[var(--accent)]"
            />
            <span>I have saved this Recovery Key in a secure place</span>
          </label>

          <button
            type="button"
            disabled={!savedConfirmed}
            onClick={async () => {
              setUserDirect(pendingUser);
              await refreshAuth();
            }}
            className="btn-primary w-full"
          >
            Open Workshop Console
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen flex items-center justify-center p-4 bg-[var(--bg-canvas)]">
      <div className="surface-card max-w-lg w-full p-6 sm:p-8">
        <div className="mb-6">
          <div className="inline-flex items-center gap-2 px-2.5 py-1 rounded-md bg-[var(--accent-soft)] text-[var(--accent-ink)] text-xs font-medium mb-3">
            Initial Shop Setup
          </div>
          <h1 className="text-xl font-semibold text-[var(--text-primary)] m-0">
            Configure Lokesh Motors Admin
          </h1>
          <p className="text-sm text-[var(--text-secondary)] mt-1.5 mb-0">
            Create your private administrator account. Once completed, public setup locks permanently and staff accounts can only be added inside Admin Settings.
          </p>
        </div>

        {error ? (
          <div className="mb-4 p-3 rounded-lg bg-[var(--status-danger-bg)] text-[var(--status-danger)] text-sm">
            {error}
          </div>
        ) : null}

        <form onSubmit={handleSubmit} className="space-y-4">
          <div>
            <label className="block text-xs font-medium text-[var(--text-secondary)] mb-1">
              Shop Name
            </label>
            <input
              type="text"
              required
              value={shopName}
              onChange={(e) => setShopName(e.target.value)}
              className="input-control"
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium text-[var(--text-secondary)] mb-1">
                Admin Full Name
              </label>
              <input
                type="text"
                required
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="Your full name"
                className="input-control"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-[var(--text-secondary)] mb-1">
                Admin Username
              </label>
              <input
                type="text"
                required
                value={username}
                onChange={(e) => setUsername(e.target.value)}
                placeholder="Choose a private username"
                className="input-control"
                autoComplete="username"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium text-[var(--text-secondary)] mb-1">
                Mobile Number (optional)
              </label>
              <input
                type="tel"
                value={mobile}
                onChange={(e) => setMobile(e.target.value)}
                className="input-control"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-[var(--text-secondary)] mb-1">
                Email (optional)
              </label>
              <input
                type="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                className="input-control"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium text-[var(--text-secondary)] mb-1">
                Password (min 8 characters)
              </label>
              <input
                type="password"
                required
                minLength={8}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                className="input-control"
                autoComplete="new-password"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-[var(--text-secondary)] mb-1">
                Confirm Password
              </label>
              <input
                type="password"
                required
                minLength={8}
                value={confirmPassword}
                onChange={(e) => setConfirmPassword(e.target.value)}
                className="input-control"
                autoComplete="new-password"
              />
            </div>
          </div>

          {requiresSetupKey ? (
            <div>
              <label className="block text-xs font-medium text-[var(--text-secondary)] mb-1">
                Server Setup Key
              </label>
              <input
                type="password"
                required
                value={setupKey}
                onChange={(e) => setSetupKey(e.target.value)}
                placeholder="Enter SETUP_KEY configured on server"
                className="input-control"
              />
            </div>
          ) : null}

          <button type="submit" disabled={submitting} className="btn-primary w-full mt-2">
            {submitting ? 'Creating Admin Account...' : 'Complete Initial Setup'}
          </button>
        </form>
      </div>
    </div>
  );
}
