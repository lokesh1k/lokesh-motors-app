import React, { useState } from 'react';
import { Eye, EyeOff, Lock, Moon, Sun, Wrench } from 'lucide-react';
import { apiRequest } from '../lib/api';
import { useAuth } from '../context/AuthContext';
import { useTheme } from '../context/ThemeContext';
import type { AuthUser } from '../types';

export function LoginPage({ onForgotPassword }: { onForgotPassword: () => void }) {
  const { branding, refreshAuth, setUserDirect } = useAuth();
  const { theme, toggleTheme } = useTheme();
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setSubmitting(true);
    try {
      const res = await apiRequest<{ user: AuthUser }>('/api/auth/login', {
        method: 'POST',
        body: JSON.stringify({ username, password }),
      });
      setUserDirect(res.user);
      await refreshAuth();
    } catch (err: unknown) {
      setError((err as Error).message || 'Sign in failed');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="min-h-screen flex flex-col justify-center items-center p-4 bg-[var(--bg-canvas)]">
      <div className="fixed top-4 right-4">
        <button
          type="button"
          onClick={toggleTheme}
          className="w-9 h-9 rounded-lg border border-[var(--border-strong)] bg-[var(--bg-surface)] text-[var(--text-secondary)] flex items-center justify-center cursor-pointer"
          aria-label="Toggle theme"
        >
          {theme === 'dark' ? <Sun className="w-4 h-4" strokeWidth={1.6} /> : <Moon className="w-4 h-4" strokeWidth={1.6} />}
        </button>
      </div>

      <div className="surface-card max-w-md w-full p-6 sm:p-8 shadow-sm">
        <div className="flex items-center gap-3 mb-6">
          {branding.logoUrl ? (
            <img
              src={branding.logoUrl}
              alt={branding.shopName}
              className="w-11 h-11 rounded-xl object-contain bg-white border border-[var(--border-hairline)]"
            />
          ) : (
            <div className="w-11 h-11 rounded-xl bg-[var(--accent)] text-white flex items-center justify-center shrink-0">
              <Wrench className="w-5 h-5" strokeWidth={1.75} />
            </div>
          )}
          <div className="min-w-0">
            <h1 className="text-lg font-semibold text-[var(--text-primary)] m-0 truncate">
              {branding.shopName || 'LOKESH MOTORS'}
            </h1>
            <p className="text-xs text-[var(--text-secondary)] m-0 truncate">
              {branding.tagline || 'Two-Wheeler Service Management'}
            </p>
          </div>
        </div>

        <div className="mb-5">
          <h2 className="text-base font-medium text-[var(--text-primary)] m-0">
            Sign in to your account
          </h2>
          <p className="text-xs text-[var(--text-secondary)] mt-1 mb-0">
            Authorized administrator and workshop staff access only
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
              Username, Mobile, or Email
            </label>
            <input
              type="text"
              required
              value={username}
              onChange={(e) => setUsername(e.target.value)}
              className="input-control"
              autoComplete="username"
              autoFocus
            />
          </div>

          <div>
            <div className="flex items-center justify-between mb-1">
              <label className="text-xs font-medium text-[var(--text-secondary)]">
                Password
              </label>
              <button
                type="button"
                onClick={onForgotPassword}
                className="text-xs text-[var(--accent)] hover:underline bg-transparent border-0 p-0 cursor-pointer"
              >
                Forgot password?
              </button>
            </div>
            <div className="relative">
              <input
                type={showPassword ? 'text' : 'password'}
                required
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                className="input-control pr-10"
                autoComplete="current-password"
              />
              <button
                type="button"
                onClick={() => setShowPassword((v) => !v)}
                className="absolute right-2.5 top-1/2 -translate-y-1/2 text-[var(--text-muted)] hover:text-[var(--text-primary)] bg-transparent border-0 p-1 cursor-pointer"
                aria-label={showPassword ? 'Hide password' : 'Show password'}
              >
                {showPassword ? <EyeOff className="w-4 h-4" strokeWidth={1.6} /> : <Eye className="w-4 h-4" strokeWidth={1.6} />}
              </button>
            </div>
          </div>

          <button type="submit" disabled={submitting} className="btn-primary w-full">
            <Lock className="w-4 h-4" strokeWidth={1.75} />
            {submitting ? 'Signing in...' : 'Sign In'}
          </button>
        </form>
      </div>
    </div>
  );
}
