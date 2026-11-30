import React, { useEffect, useState } from 'react';
import {
  Check,
  Copy,
  Database,
  Download,
  KeyRound,
  Save,
  Trash2,
  Upload,
} from 'lucide-react';
import { apiRequest, apiUrl } from '../lib/api';
import { useAuth } from '../context/AuthContext';
import { useTheme } from '../context/ThemeContext';
import { useToast } from '../context/ToastContext';
import type { ShopSettings } from '../types';
import { ConfirmModal } from '../components/ConfirmModal';
import type { AppSection } from '../components/GlobalSearch';

export function SettingsPage({
  onNavigate,
}: {
  onNavigate: (section: AppSection) => void;
}) {
  const { settings, setSettingsDirect, logoutAll } = useAuth();
  const { setTheme } = useTheme();
  const { showToast } = useToast();

  const [shopName, setShopName] = useState('LOKESH MOTORS');
  const [tagline, setTagline] = useState('');
  const [phone, setPhone] = useState('');
  const [whatsappNumber, setWhatsappNumber] = useState('');
  const [address, setAddress] = useState('');
  const [gstNumber, setGstNumber] = useState('');
  const [upiId, setUpiId] = useState('');
  const [upiPayeeName, setUpiPayeeName] = useState('');
  const [invoicePrefix, setInvoicePrefix] = useState('LM-INV');
  const [defaultTheme, setDefaultTheme] = useState<'light' | 'dark'>('light');
  const [layoutStyle, setLayoutStyle] = useState<'classic' | 'compact' | 'detailed'>('classic');
  const [accentColor, setAccentColor] = useState('#D97706');
  const [showLogo, setShowLogo] = useState(true);
  const [showQrOnInvoice, setShowQrOnInvoice] = useState(true);
  const [footerNote, setFooterNote] = useState('');
  const [termsText, setTermsText] = useState('');
  const [defaultEstimatedHours, setDefaultEstimatedHours] = useState('4');
  const [defaultLabourNote, setDefaultLabourNote] = useState('');
  const [enableGstField, setEnableGstField] = useState(false);

  const [saving, setSaving] = useState(false);
  const [uploadingMedia, setUploadingMedia] = useState<'logo' | 'upi_qr' | null>(null);

  // Admin Recovery Key regeneration
  const [recPassword, setRecPassword] = useState('');
  const [newRecoveryKey, setNewRecoveryKey] = useState<string | null>(null);
  const [copiedRec, setCopiedRec] = useState(false);

  // Backup restore
  const [restoreJson, setRestoreJson] = useState<unknown>(null);
  const [restoreFileName, setRestoreFileName] = useState('');
  const [restoring, setRestoring] = useState(false);

  useEffect(() => {
    if (!settings) return;
    setShopName(settings.shopName || 'LOKESH MOTORS');
    setTagline(settings.tagline || '');
    setPhone(settings.phone || '');
    setWhatsappNumber(settings.whatsappNumber || '');
    setAddress(settings.address || '');
    setGstNumber(settings.gstNumber || '');
    setUpiId(settings.upiId || '');
    setUpiPayeeName(settings.upiPayeeName || settings.shopName || 'LOKESH MOTORS');
    setInvoicePrefix(settings.invoicePrefix || 'LM-INV');
    setDefaultTheme(settings.defaultTheme || 'light');
    setLayoutStyle(settings.invoiceDesign?.layoutStyle || 'classic');
    setAccentColor(settings.invoiceDesign?.accentColor || '#D97706');
    setShowLogo(settings.invoiceDesign?.showLogo !== false);
    setShowQrOnInvoice(settings.invoiceDesign?.showQrOnInvoice !== false);
    setFooterNote(settings.invoiceDesign?.footerNote || '');
    setTermsText(settings.invoiceDesign?.termsText || '');
    setDefaultEstimatedHours(String(settings.preferences?.defaultEstimatedHours || 4));
    setDefaultLabourNote(settings.preferences?.defaultLabourNote || '');
    setEnableGstField(Boolean(settings.preferences?.enableGstField));
  }, [settings]);

  const handleSaveSettings = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      const res = await apiRequest<{ settings: ShopSettings }>('/api/settings', {
        method: 'PUT',
        body: JSON.stringify({
          shopName,
          tagline,
          phone,
          whatsappNumber,
          address,
          gstNumber,
          upiId,
          upiPayeeName: upiPayeeName || shopName,
          invoicePrefix,
          defaultTheme,
          invoiceDesign: {
            layoutStyle,
            accentColor,
            showLogo,
            showQrOnInvoice,
            footerNote,
            termsText,
          },
          preferences: {
            defaultEstimatedHours: Number(defaultEstimatedHours || 4),
            defaultLabourNote,
            enableGstField,
          },
        }),
      });
      setSettingsDirect(res.settings);
      setTheme(res.settings.defaultTheme);
      showToast('Business settings saved and synced across all devices', 'success');
    } catch (err: unknown) {
      showToast((err as Error).message || 'Could not save settings', 'error');
    } finally {
      setSaving(false);
    }
  };

  const handleUploadMedia = async (kind: 'logo' | 'upi_qr', file: File) => {
    setUploadingMedia(kind);
    try {
      const formData = new FormData();
      formData.append('file', file);
      const res = await apiRequest<{ settings: ShopSettings }>(`/api/settings/media/${kind}`, {
        method: 'POST',
        body: formData,
      });
      setSettingsDirect(res.settings);
      showToast(kind === 'logo' ? 'Shop logo updated' : 'UPI QR code updated', 'success');
    } catch (err: unknown) {
      showToast((err as Error).message || 'Upload failed', 'error');
    } finally {
      setUploadingMedia(null);
    }
  };

  const handleRemoveMedia = async (kind: 'logo' | 'upi_qr') => {
    try {
      const res = await apiRequest<{ settings: ShopSettings }>(`/api/settings/media/${kind}`, {
        method: 'DELETE',
      });
      setSettingsDirect(res.settings);
      showToast(kind === 'logo' ? 'Shop logo removed' : 'UPI QR code removed', 'success');
    } catch (err: unknown) {
      showToast((err as Error).message || 'Could not remove media', 'error');
    }
  };

  const handleRegenerateRecoveryKey = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      const res = await apiRequest<{ recoveryKey: string }>('/api/auth/regenerate-recovery-key', {
        method: 'POST',
        body: JSON.stringify({ currentPassword: recPassword }),
      });
      setNewRecoveryKey(res.recoveryKey);
      setRecPassword('');
      setCopiedRec(false);
      showToast('New Admin Recovery Key generated', 'success');
    } catch (err: unknown) {
      showToast((err as Error).message || 'Could not regenerate recovery key', 'error');
    }
  };

  const handleSelectRestoreFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const text = await file.text();
      const parsed = JSON.parse(text);
      setRestoreJson(parsed);
      setRestoreFileName(file.name);
    } catch {
      showToast('Invalid JSON backup file', 'error');
    }
  };

  const handleConfirmRestore = async () => {
    if (!restoreJson) return;
    setRestoring(true);
    try {
      await apiRequest('/api/settings/backup/restore', {
        method: 'POST',
        body: JSON.stringify(restoreJson),
      });
      showToast('Database restored from backup', 'success');
      setRestoreJson(null);
      setRestoreFileName('');
    } catch (err: unknown) {
      showToast((err as Error).message || 'Restore failed', 'error');
    } finally {
      setRestoring(false);
    }
  };

  return (
    <div className="space-y-6 max-w-5xl">
      <form onSubmit={handleSaveSettings} className="space-y-6">
        {/* Shop Identity & Contact */}
        <section className="surface-card p-5 space-y-4">
          <div>
            <h2 className="text-base font-semibold m-0">Shop Profile & Contact</h2>
            <p className="text-xs text-[var(--text-secondary)] mt-0.5 mb-0">
              Updates reflect immediately on every staff device and printed invoice
            </p>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
            <div>
              <label className="block text-xs font-medium text-[var(--text-secondary)] mb-1">
                Shop Name *
              </label>
              <input
                type="text"
                required
                value={shopName}
                onChange={(e) => setShopName(e.target.value)}
                className="input-control"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-[var(--text-secondary)] mb-1">
                Tagline
              </label>
              <input
                type="text"
                value={tagline}
                onChange={(e) => setTagline(e.target.value)}
                className="input-control"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-[var(--text-secondary)] mb-1">
                Shop Contact Number
              </label>
              <input
                type="tel"
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
                className="input-control font-mono-num"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-[var(--text-secondary)] mb-1">
                WhatsApp Number
              </label>
              <input
                type="tel"
                value={whatsappNumber}
                onChange={(e) => setWhatsappNumber(e.target.value)}
                className="input-control font-mono-num"
              />
            </div>
            <div className="sm:col-span-2">
              <label className="block text-xs font-medium text-[var(--text-secondary)] mb-1">
                Shop Address
              </label>
              <input
                type="text"
                value={address}
                onChange={(e) => setAddress(e.target.value)}
                className="input-control"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-[var(--text-secondary)] mb-1">
                GST Number (optional)
              </label>
              <input
                type="text"
                value={gstNumber}
                onChange={(e) => setGstNumber(e.target.value)}
                className="input-control font-mono-num"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-[var(--text-secondary)] mb-1">
                Default App Theme
              </label>
              <select
                value={defaultTheme}
                onChange={(e) => setDefaultTheme(e.target.value as 'light' | 'dark')}
                className="input-control"
              >
                <option value="light">Light Theme</option>
                <option value="dark">Dark Theme</option>
              </select>
            </div>
          </div>
        </section>

        {/* UPI & Payment Configuration */}
        <section className="surface-card p-5 space-y-4">
          <h2 className="text-base font-semibold m-0">UPI & Payment Settings</h2>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
            <div>
              <label className="block text-xs font-medium text-[var(--text-secondary)] mb-1">
                Shop UPI ID
              </label>
              <input
                type="text"
                value={upiId}
                onChange={(e) => setUpiId(e.target.value)}
                placeholder="e.g. lokeshmotors@okicici"
                className="input-control font-mono-num"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-[var(--text-secondary)] mb-1">
                UPI Payee Name
              </label>
              <input
                type="text"
                value={upiPayeeName}
                onChange={(e) => setUpiPayeeName(e.target.value)}
                className="input-control"
              />
            </div>
          </div>
        </section>

        {/* Invoice Design & Workshop Preferences */}
        <section className="surface-card p-5 space-y-4">
          <h2 className="text-base font-semibold m-0">Invoice Design & Business Preferences</h2>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3.5">
            <div>
              <label className="block text-xs font-medium text-[var(--text-secondary)] mb-1">
                Invoice Number Prefix
              </label>
              <input
                type="text"
                value={invoicePrefix}
                onChange={(e) => setInvoicePrefix(e.target.value.toUpperCase())}
                className="input-control font-mono-num uppercase"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-[var(--text-secondary)] mb-1">
                Invoice Layout
              </label>
              <select
                value={layoutStyle}
                onChange={(e) => setLayoutStyle(e.target.value as 'classic' | 'compact' | 'detailed')}
                className="input-control"
              >
                <option value="classic">Classic</option>
                <option value="compact">Compact</option>
                <option value="detailed">Detailed</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-[var(--text-secondary)] mb-1">
                Default Est. Delivery Hours
              </label>
              <input
                type="number"
                min={1}
                max={720}
                value={defaultEstimatedHours}
                onChange={(e) => setDefaultEstimatedHours(e.target.value)}
                className="input-control font-mono-num"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
            <div>
              <label className="block text-xs font-medium text-[var(--text-secondary)] mb-1">
                Invoice Footer Note
              </label>
              <input
                type="text"
                value={footerNote}
                onChange={(e) => setFooterNote(e.target.value)}
                className="input-control"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-[var(--text-secondary)] mb-1">
                Default Labour / Billing Note
              </label>
              <input
                type="text"
                value={defaultLabourNote}
                onChange={(e) => setDefaultLabourNote(e.target.value)}
                className="input-control"
              />
            </div>
            <div className="sm:col-span-2">
              <label className="block text-xs font-medium text-[var(--text-secondary)] mb-1">
                Invoice Terms & Warranty Note
              </label>
              <input
                type="text"
                value={termsText}
                onChange={(e) => setTermsText(e.target.value)}
                className="input-control"
              />
            </div>
          </div>

          <div className="flex flex-wrap gap-5 pt-1 text-sm">
            <label className="flex items-center gap-2 cursor-pointer">
              <input
                type="checkbox"
                checked={showLogo}
                onChange={(e) => setShowLogo(e.target.checked)}
                className="accent-[var(--accent)]"
              />
              Show Shop Logo on Invoices
            </label>
            <label className="flex items-center gap-2 cursor-pointer">
              <input
                type="checkbox"
                checked={showQrOnInvoice}
                onChange={(e) => setShowQrOnInvoice(e.target.checked)}
                className="accent-[var(--accent)]"
              />
              Show UPI QR on Unpaid Invoices
            </label>
          </div>

          <div className="pt-2">
            <button type="submit" disabled={saving} className="btn-primary">
              <Save className="w-4 h-4" strokeWidth={1.75} />
              {saving ? 'Saving Settings...' : 'Save Business Settings'}
            </button>
          </div>
        </section>
      </form>

      {/* Shop Logo & UPI QR Uploads */}
      <section className="grid grid-cols-1 md:grid-cols-2 gap-4">
        <div className="surface-card p-5 space-y-3">
          <h3 className="text-base font-semibold m-0">Shop Logo</h3>
          <div className="flex items-center gap-4">
            {settings?.logoUrl ? (
              <img
                src={settings.logoUrl}
                alt="Shop logo"
                className="w-20 h-20 object-contain rounded-xl bg-white border border-[var(--border-strong)]"
              />
            ) : (
              <div className="w-20 h-20 rounded-xl border border-dashed border-[var(--border-strong)] flex items-center justify-center text-xs text-[var(--text-muted)]">
                No logo
              </div>
            )}
            <div className="space-y-2">
              <label className="btn-secondary text-xs cursor-pointer">
                <Upload className="w-3.5 h-3.5" strokeWidth={1.75} />
                {uploadingMedia === 'logo' ? 'Uploading...' : 'Upload Logo'}
                <input
                  type="file"
                  accept="image/png,image/jpeg,image/webp"
                  className="hidden"
                  onChange={(e) => {
                    const f = e.target.files?.[0];
                    if (f) handleUploadMedia('logo', f);
                  }}
                />
              </label>
              {settings?.logoUrl ? (
                <button
                  type="button"
                  onClick={() => handleRemoveMedia('logo')}
                  className="btn-danger text-xs min-h-[32px]"
                >
                  <Trash2 className="w-3.5 h-3.5" strokeWidth={1.6} />
                  Remove
                </button>
              ) : null}
            </div>
          </div>
        </div>

        <div className="surface-card p-5 space-y-3">
          <h3 className="text-base font-semibold m-0">Shop Payment QR Code</h3>
          <div className="flex items-center gap-4">
            {settings?.qrUrl ? (
              <img
                src={settings.qrUrl}
                alt="Shop UPI QR"
                className="w-20 h-20 object-contain rounded-xl bg-white border border-[var(--border-strong)] p-1"
              />
            ) : (
              <div className="w-20 h-20 rounded-xl border border-dashed border-[var(--border-strong)] flex items-center justify-center text-xs text-[var(--text-muted)]">
                No QR
              </div>
            )}
            <div className="space-y-2">
              <label className="btn-secondary text-xs cursor-pointer">
                <Upload className="w-3.5 h-3.5" strokeWidth={1.75} />
                {uploadingMedia === 'upi_qr' ? 'Uploading...' : 'Upload QR Image'}
                <input
                  type="file"
                  accept="image/png,image/jpeg,image/webp"
                  className="hidden"
                  onChange={(e) => {
                    const f = e.target.files?.[0];
                    if (f) handleUploadMedia('upi_qr', f);
                  }}
                />
              </label>
              {settings?.qrUrl ? (
                <button
                  type="button"
                  onClick={() => handleRemoveMedia('upi_qr')}
                  className="btn-danger text-xs min-h-[32px]"
                >
                  <Trash2 className="w-3.5 h-3.5" strokeWidth={1.6} />
                  Remove
                </button>
              ) : null}
            </div>
          </div>
        </div>
      </section>

      {/* Database Backups & Recovery */}
      <section className="surface-card p-5 space-y-4">
        <div className="flex items-start justify-between gap-3 flex-wrap">
          <div>
            <h2 className="text-base font-semibold m-0 flex items-center gap-2">
              <Database className="w-4 h-4 text-[var(--accent)]" strokeWidth={1.75} />
              Database Backups & Recovery
            </h2>
            <p className="text-xs text-[var(--text-secondary)] mt-0.5 mb-0">
              Active Engine: <strong className="uppercase">{settings?.dbDialect || 'SQLITE'}</strong> · Download verified full backups or restore from a previous snapshot
            </p>
          </div>
          <button
            type="button"
            onClick={() => onNavigate('staff')}
            className="btn-secondary text-xs"
          >
            Manage Staff & Permissions
          </button>
        </div>

        <div className="flex flex-wrap gap-3">
          <a
            href={apiUrl('/api/settings/backup/export')}
            className="btn-secondary text-xs no-underline"
          >
            <Download className="w-3.5 h-3.5" strokeWidth={1.75} />
            Download JSON Backup
          </a>
          {settings?.dbDialect !== 'postgres' ? (
            <a
              href={apiUrl('/api/settings/backup/sqlite')}
              className="btn-secondary text-xs no-underline"
            >
              <Download className="w-3.5 h-3.5" strokeWidth={1.75} />
              Download SQLite (.db) Snapshot
            </a>
          ) : null}
          <label className="btn-secondary text-xs cursor-pointer">
            <Upload className="w-3.5 h-3.5" strokeWidth={1.75} />
            Restore from JSON Backup
            <input
              type="file"
              accept=".json,application/json"
              className="hidden"
              onChange={handleSelectRestoreFile}
            />
          </label>
        </div>
      </section>

      {/* Security: Admin Recovery Key & Active Sessions */}
      <section className="surface-card p-5 space-y-4">
        <h2 className="text-base font-semibold m-0 flex items-center gap-2">
          <KeyRound className="w-4 h-4 text-[var(--accent)]" strokeWidth={1.75} />
          Admin Security & Recovery Key
        </h2>
        <form onSubmit={handleRegenerateRecoveryKey} className="flex flex-col sm:flex-row gap-3 items-end">
          <div className="flex-1 w-full">
            <label className="block text-xs font-medium text-[var(--text-secondary)] mb-1">
              Confirm Current Admin Password to Generate a New Recovery Key
            </label>
            <input
              type="password"
              required
              value={recPassword}
              onChange={(e) => setRecPassword(e.target.value)}
              className="input-control"
            />
          </div>
          <button type="submit" className="btn-secondary shrink-0 text-xs">
            Regenerate Recovery Key
          </button>
          <button type="button" onClick={logoutAll} className="btn-danger shrink-0 text-xs">
            Logout All Devices
          </button>
        </form>

        {newRecoveryKey ? (
          <div className="surface-subtle p-3.5 flex items-center justify-between gap-3">
            <div>
              <div className="text-xs text-[var(--text-secondary)]">
                New Private Recovery Key (save safely):
              </div>
              <code className="font-mono-num text-sm font-semibold">{newRecoveryKey}</code>
            </div>
            <button
              type="button"
              onClick={async () => {
                await navigator.clipboard.writeText(newRecoveryKey);
                setCopiedRec(true);
              }}
              className="btn-secondary text-xs"
            >
              {copiedRec ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
            </button>
          </div>
        ) : null}
      </section>

      <ConfirmModal
        open={Boolean(restoreJson)}
        title="Restore Database Backup"
        description={`Restoring "${restoreFileName}" will replace current customers, vehicles, services, invoices, payments, and settings with the verified backup snapshot.`}
        confirmLabel="Verify & Restore"
        danger
        loading={restoring}
        onConfirm={handleConfirmRestore}
        onCancel={() => {
          setRestoreJson(null);
          setRestoreFileName('');
        }}
      />
    </div>
  );
}
