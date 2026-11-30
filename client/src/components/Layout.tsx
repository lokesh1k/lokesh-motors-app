import React, { useEffect, useState } from 'react';
import {
  BarChart3,
  Bike,
  CreditCard,
  FileText,
  KeyRound,
  LayoutDashboard,
  LogOut,
  Menu,
  Moon,
  Search,
  Settings,
  Sun,
  Users,
  UserCog,
  WifiOff,
  Wrench,
  X,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useTheme } from '../context/ThemeContext';
import { useRealtime } from '../context/RealtimeContext';
import { useToast } from '../context/ToastContext';
import { apiRequest } from '../lib/api';
import type { AppSection } from './GlobalSearch';
import { GlobalSearch } from './GlobalSearch';
import { InstallPromptBanner } from './InstallPromptBanner';

export interface NavItem {
  id: AppSection;
  label: string;
  shortLabel: string;
  icon: React.ComponentType<{ className?: string; strokeWidth?: number }>;
  visible: boolean;
}

export function Layout({
  activeSection,
  onNavigate,
  children,
}: {
  activeSection: AppSection;
  onNavigate: (section: AppSection, focusId?: string) => void;
  children: React.ReactNode;
}) {
  const { user, settings, isOnline, logout, hasPermission, setUserDirect } = useAuth();
  const { theme, toggleTheme } = useTheme();
  const { connectionState } = useRealtime();
  const { showToast } = useToast();

  const [searchOpen, setSearchOpen] = useState(false);
  const [moreOpen, setMoreOpen] = useState(false);
  const [passwordModalOpen, setPasswordModalOpen] = useState(false);
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [savingPassword, setSavingPassword] = useState(false);

  useEffect(() => {
    if (user?.mustChangePassword) {
      setPasswordModalOpen(true);
    }
  }, [user?.mustChangePassword]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setSearchOpen(true);
      } else if (e.key === 'Escape') {
        setSearchOpen(false);
        setMoreOpen(false);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  if (!user) return null;

  const isAdmin = user.role === 'ADMIN';
  const allNavItems: NavItem[] = [
    {
      id: 'dashboard',
      label: 'Dashboard',
      shortLabel: 'Home',
      icon: LayoutDashboard,
      visible: isAdmin || hasPermission('viewDashboard'),
    },
    {
      id: 'customers',
      label: 'Customers',
      shortLabel: 'Customers',
      icon: Users,
      visible:
        isAdmin ||
        hasPermission('manageCustomers') ||
        hasPermission('createServices') ||
        hasPermission('manageBilling'),
    },
    {
      id: 'vehicles',
      label: 'Vehicles',
      shortLabel: 'Vehicles',
      icon: Bike,
      visible:
        isAdmin ||
        hasPermission('manageVehicles') ||
        hasPermission('manageCustomers') ||
        hasPermission('createServices'),
    },
    {
      id: 'services',
      label: 'Service Management',
      shortLabel: 'Services',
      icon: Wrench,
      visible:
        isAdmin ||
        hasPermission('createServices') ||
        hasPermission('updateServiceStatus'),
    },
    {
      id: 'billing',
      label: 'Billing & Invoices',
      shortLabel: 'Billing',
      icon: FileText,
      visible: isAdmin || hasPermission('manageBilling') || hasPermission('managePayments'),
    },
    {
      id: 'payments',
      label: 'Payments',
      shortLabel: 'Payments',
      icon: CreditCard,
      visible: isAdmin || hasPermission('managePayments') || hasPermission('manageBilling'),
    },
    {
      id: 'staff',
      label: 'Staff Management',
      shortLabel: 'Staff',
      icon: UserCog,
      visible: isAdmin,
    },
    {
      id: 'reports',
      label: 'Reports',
      shortLabel: 'Reports',
      icon: BarChart3,
      visible: isAdmin || hasPermission('viewReports'),
    },
    {
      id: 'settings',
      label: 'Settings',
      shortLabel: 'Settings',
      icon: Settings,
      visible: isAdmin,
    },
  ];
  const navItems = allNavItems.filter((item) => item.visible);

  // Mobile bottom nav shows up to 4 primary items + More button
  const primaryMobileIds: AppSection[] = ['dashboard', 'services', 'billing', 'customers'];
  const mobileBarItems = navItems.filter((n) => primaryMobileIds.includes(n.id)).slice(0, 4);

  const shopName = settings?.shopName || 'LOKESH MOTORS';
  const activeItem = navItems.find((n) => n.id === activeSection) || navItems[0];

  const handlePasswordSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (newPassword.length < 8) {
      showToast('New password must be at least 8 characters', 'error');
      return;
    }
    if (newPassword !== confirmPassword) {
      showToast('New passwords do not match', 'error');
      return;
    }
    setSavingPassword(true);
    try {
      const res = await apiRequest<{ user: typeof user }>('/api/auth/change-password', {
        method: 'POST',
        body: JSON.stringify({ currentPassword, newPassword }),
      });
      setUserDirect(res.user);
      setCurrentPassword('');
      setNewPassword('');
      setConfirmPassword('');
      setPasswordModalOpen(false);
      showToast('Password updated', 'success');
    } catch (err: unknown) {
      showToast((err as Error).message || 'Failed to update password', 'error');
    } finally {
      setSavingPassword(false);
    }
  };

  const syncDotColor = !isOnline
    ? 'bg-red-500'
    : connectionState === 'connected'
      ? 'bg-emerald-500'
      : connectionState === 'connecting'
        ? 'bg-amber-500'
        : 'bg-zinc-400';

  const syncLabel = !isOnline
    ? 'Offline'
    : connectionState === 'connected'
      ? 'Live Sync'
      : connectionState === 'connecting'
        ? 'Syncing'
        : 'Disconnected';

  return (
    <div className="min-h-screen flex bg-[var(--bg-canvas)] text-[var(--text-primary)]">
      {/* Desktop Sidebar */}
      <aside className="no-print hidden lg:flex lg:flex-col lg:w-64 lg:fixed lg:inset-y-0 border-r border-[var(--border-hairline)] bg-[var(--bg-nav)] z-30">
        <div className="px-4 py-4 border-b border-[var(--border-hairline)] flex items-center gap-3">
          {settings?.logoUrl ? (
            <img
              src={settings.logoUrl}
              alt={shopName}
              className="w-9 h-9 rounded-lg object-contain border border-[var(--border-hairline)] bg-white shrink-0"
            />
          ) : (
            <div className="w-9 h-9 rounded-lg bg-[var(--accent)] text-white flex items-center justify-center font-semibold text-sm shrink-0">
              LM
            </div>
          )}
          <div className="min-w-0">
            <div className="text-sm font-semibold tracking-tight text-[var(--text-primary)] truncate">
              {shopName}
            </div>
            <div className="text-xs text-[var(--text-muted)] truncate">
              {user.role === 'ADMIN' ? 'Admin Console' : 'Workshop Staff'}
            </div>
          </div>
        </div>

        <nav className="flex-1 overflow-y-auto px-3 py-4 space-y-1">
          {navItems.map((item) => {
            const Icon = item.icon;
            const active = activeSection === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => onNavigate(item.id)}
                className={`w-full flex items-center gap-3 px-3 h-9 rounded-lg text-sm font-medium transition-colors cursor-pointer border text-left ${
                  active
                    ? 'bg-[var(--bg-surface)] text-[var(--text-primary)] border-[var(--border-strong)] shadow-xs'
                    : 'bg-transparent text-[var(--text-secondary)] border-transparent hover:bg-[var(--bg-surface)]/60 hover:text-[var(--text-primary)]'
                }`}
              >
                <Icon
                  className={`w-4 h-4 shrink-0 ${active ? 'text-[var(--accent)]' : 'text-[var(--text-muted)]'}`}
                  strokeWidth={1.6}
                />
                <span className="truncate">{item.label}</span>
              </button>
            );
          })}
        </nav>

        <div className="p-3 border-t border-[var(--border-hairline)] space-y-2">
          <div className="px-2.5 py-2 rounded-lg bg-[var(--bg-surface)] border border-[var(--border-hairline)]">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-medium text-[var(--text-primary)] truncate">
                {user.name}
              </span>
              <span className="text-[11px] px-1.5 py-0.5 rounded bg-[var(--accent-soft)] text-[var(--accent-ink)] font-medium">
                {user.role}
              </span>
            </div>
            <div className="text-[11px] text-[var(--text-muted)] truncate mt-0.5">
              @{user.username}
            </div>
          </div>

          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => setPasswordModalOpen(true)}
              className="btn-secondary flex-1 min-h-[36px] text-xs px-2.5"
              title="Change Password"
            >
              <KeyRound className="w-3.5 h-3.5" strokeWidth={1.6} />
              Password
            </button>
            <button
              type="button"
              onClick={logout}
              className="btn-secondary flex-1 min-h-[36px] text-xs px-2.5 text-[var(--status-danger)]"
            >
              <LogOut className="w-3.5 h-3.5" strokeWidth={1.6} />
              Logout
            </button>
          </div>
        </div>
      </aside>

      {/* Main Content Area */}
      <div className="flex-1 lg:pl-64 flex flex-col min-w-0">
        {/* Top Bar */}
        <header className="no-print sticky top-0 z-20 bg-[var(--bg-canvas)]/95 backdrop-blur-sm border-b border-[var(--border-hairline)] safe-top">
          <div className="px-4 sm:px-6 h-14 flex items-center justify-between gap-3 max-w-[1520px] mx-auto">
            <div className="flex items-center gap-2.5 min-w-0">
              <div className="lg:hidden flex items-center gap-2 min-w-0">
                {settings?.logoUrl ? (
                  <img
                    src={settings.logoUrl}
                    alt={shopName}
                    className="w-7 h-7 rounded-md object-contain bg-white border border-[var(--border-hairline)]"
                  />
                ) : (
                  <div className="w-7 h-7 rounded-md bg-[var(--accent)] text-white flex items-center justify-center font-semibold text-xs shrink-0">
                    LM
                  </div>
                )}
              </div>
              <h1 className="text-base sm:text-lg font-semibold text-[var(--text-primary)] truncate m-0">
                {activeItem?.label || shopName}
              </h1>
            </div>

            <div className="flex items-center gap-2 shrink-0">
              {/* Global Search Trigger */}
              <button
                type="button"
                onClick={() => setSearchOpen(true)}
                className="flex items-center gap-2 h-9 px-3 rounded-lg border border-[var(--border-strong)] bg-[var(--bg-surface)] text-[var(--text-secondary)] hover:text-[var(--text-primary)] text-xs cursor-pointer"
              >
                <Search className="w-3.5 h-3.5" strokeWidth={1.75} />
                <span className="hidden sm:inline">Search</span>
                <kbd className="hidden md:inline-block text-[10px] font-mono-num px-1.5 py-0.5 rounded bg-[var(--bg-subtle)] border border-[var(--border-hairline)] text-[var(--text-muted)]">
                  Ctrl K
                </kbd>
              </button>

              {/* Live Sync Indicator */}
              <div
                className="flex items-center gap-1.5 h-9 px-2.5 rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-surface)] text-xs text-[var(--text-secondary)]"
                title={`Centralized database status: ${syncLabel}`}
              >
                <span className={`w-2 h-2 rounded-full ${syncDotColor}`} />
                <span className="hidden sm:inline">{syncLabel}</span>
              </div>

              {/* Theme Toggle */}
              <button
                type="button"
                onClick={toggleTheme}
                className="w-9 h-9 rounded-lg border border-[var(--border-strong)] bg-[var(--bg-surface)] text-[var(--text-secondary)] hover:text-[var(--text-primary)] flex items-center justify-center cursor-pointer"
                aria-label="Toggle light or dark theme"
                title={theme === 'dark' ? 'Switch to light theme' : 'Switch to dark theme'}
              >
                {theme === 'dark' ? (
                  <Sun className="w-4 h-4" strokeWidth={1.6} />
                ) : (
                  <Moon className="w-4 h-4" strokeWidth={1.6} />
                )}
              </button>
            </div>
          </div>

          {!isOnline ? (
            <div className="bg-red-600 text-white text-xs font-medium px-4 py-2 flex items-center justify-center gap-2">
              <WifiOff className="w-3.5 h-3.5 shrink-0" strokeWidth={1.75} />
              <span>
                You are offline. Changes cannot be saved until internet connectivity to the central shop database is restored.
              </span>
            </div>
          ) : null}
        </header>

        {/* Page Body */}
        <main className="flex-1 px-4 sm:px-6 py-5 pb-24 lg:pb-8 max-w-[1520px] w-full mx-auto min-w-0">
          <InstallPromptBanner />
          {children}
        </main>
      </div>

      {/* Mobile Bottom Navigation */}
      <nav className="no-print lg:hidden fixed bottom-0 inset-x-0 z-30 bg-[var(--bg-surface)] border-t border-[var(--border-strong)] safe-bottom">
        <div className="grid grid-cols-5 h-14">
          {mobileBarItems.map((item) => {
            const Icon = item.icon;
            const active = activeSection === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => onNavigate(item.id)}
                className={`flex flex-col items-center justify-center gap-0.5 bg-transparent border-0 cursor-pointer px-1 ${
                  active ? 'text-[var(--accent)]' : 'text-[var(--text-secondary)]'
                }`}
              >
                <Icon className="w-5 h-5" strokeWidth={active ? 2 : 1.6} />
                <span className="text-[11px] font-medium truncate max-w-full">
                  {item.shortLabel}
                </span>
              </button>
            );
          })}

          <button
            type="button"
            onClick={() => setMoreOpen(true)}
            className={`flex flex-col items-center justify-center gap-0.5 bg-transparent border-0 cursor-pointer px-1 ${
              !primaryMobileIds.includes(activeSection)
                ? 'text-[var(--accent)]'
                : 'text-[var(--text-secondary)]'
            }`}
          >
            <Menu className="w-5 h-5" strokeWidth={1.6} />
            <span className="text-[11px] font-medium">More</span>
          </button>
        </div>
      </nav>

      {/* Mobile More Menu Drawer */}
      {moreOpen ? (
        <div
          className="no-print lg:hidden fixed inset-0 z-50 bg-black/55 flex items-end"
          onClick={() => setMoreOpen(false)}
        >
          <div
            className="w-full rounded-t-2xl bg-[var(--bg-surface)] border-t border-[var(--border-strong)] p-4 pb-8 max-h-[82vh] overflow-y-auto"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between pb-3 mb-3 border-b border-[var(--border-hairline)]">
              <div>
                <div className="text-sm font-semibold text-[var(--text-primary)]">{user.name}</div>
                <div className="text-xs text-[var(--text-muted)]">
                  @{user.username} · {user.role}
                </div>
              </div>
              <button
                type="button"
                onClick={() => setMoreOpen(false)}
                className="p-2 text-[var(--text-muted)] bg-transparent border-0 cursor-pointer"
              >
                <X className="w-5 h-5" strokeWidth={1.5} />
              </button>
            </div>

            <div className="grid grid-cols-2 gap-2">
              {navItems.map((item) => {
                const Icon = item.icon;
                const active = activeSection === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => {
                      onNavigate(item.id);
                      setMoreOpen(false);
                    }}
                    className={`flex items-center gap-2.5 p-3 rounded-xl border text-left text-sm font-medium cursor-pointer ${
                      active
                        ? 'bg-[var(--accent-soft)] border-[var(--accent)] text-[var(--text-primary)]'
                        : 'bg-[var(--bg-subtle)] border-[var(--border-hairline)] text-[var(--text-primary)]'
                    }`}
                  >
                    <Icon className="w-4 h-4 text-[var(--accent)] shrink-0" strokeWidth={1.75} />
                    <span className="truncate">{item.label}</span>
                  </button>
                );
              })}
            </div>

            <div className="mt-4 pt-3 border-t border-[var(--border-hairline)] flex gap-2">
              <button
                type="button"
                onClick={() => {
                  setMoreOpen(false);
                  setPasswordModalOpen(true);
                }}
                className="btn-secondary flex-1 text-xs"
              >
                <KeyRound className="w-4 h-4" strokeWidth={1.6} />
                Change Password
              </button>
              <button
                type="button"
                onClick={() => {
                  setMoreOpen(false);
                  logout();
                }}
                className="btn-danger flex-1 text-xs"
              >
                <LogOut className="w-4 h-4" strokeWidth={1.6} />
                Logout
              </button>
            </div>
          </div>
        </div>
      ) : null}

      {/* Global Search Modal */}
      <GlobalSearch open={searchOpen} onClose={() => setSearchOpen(false)} onNavigate={onNavigate} />

      {/* Change Password Modal */}
      {passwordModalOpen ? (
        <div className="no-print fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60">
          <form onSubmit={handlePasswordSubmit} className="surface-card max-w-md w-full p-5 shadow-2xl space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="text-base font-semibold m-0">
                {user.mustChangePassword ? 'Password Update Required' : 'Change Password'}
              </h3>
              {!user.mustChangePassword ? (
                <button
                  type="button"
                  onClick={() => setPasswordModalOpen(false)}
                  className="text-[var(--text-muted)] bg-transparent border-0 p-1 cursor-pointer"
                >
                  <X className="w-4 h-4" strokeWidth={1.5} />
                </button>
              ) : null}
            </div>
            {user.mustChangePassword ? (
              <p className="text-xs text-[var(--status-warn)] bg-[var(--status-warn-bg)] p-2.5 rounded-lg m-0">
                Your temporary password must be changed before continuing.
              </p>
            ) : null}
            <div>
              <label className="block text-xs font-medium text-[var(--text-secondary)] mb-1">
                Current Password
              </label>
              <input
                type="password"
                required
                value={currentPassword}
                onChange={(e) => setCurrentPassword(e.target.value)}
                className="input-control"
                autoComplete="current-password"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-[var(--text-secondary)] mb-1">
                New Password (minimum 8 characters)
              </label>
              <input
                type="password"
                required
                minLength={8}
                value={newPassword}
                onChange={(e) => setNewPassword(e.target.value)}
                className="input-control"
                autoComplete="new-password"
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
                autoComplete="new-password"
              />
            </div>
            <div className="flex justify-end gap-2 pt-2">
              {!user.mustChangePassword ? (
                <button
                  type="button"
                  onClick={() => setPasswordModalOpen(false)}
                  className="btn-secondary"
                >
                  Cancel
                </button>
              ) : null}
              <button type="submit" disabled={savingPassword} className="btn-primary">
                {savingPassword ? 'Updating...' : 'Update Password'}
              </button>
            </div>
          </form>
        </div>
      ) : null}
    </div>
  );
}
