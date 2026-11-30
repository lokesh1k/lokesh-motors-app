import React, { useEffect, useState } from 'react';
import { Download, Smartphone, X } from 'lucide-react';
import { isIosDevice, isStandaloneMode, type BeforeInstallPromptEvent } from '../lib/pwa';

export function InstallPromptBanner() {
  const [deferredPrompt, setDeferredPrompt] = useState<BeforeInstallPromptEvent | null>(null);
  const [showIosGuide, setShowIosGuide] = useState(false);
  const [dismissed, setDismissed] = useState(() => {
    try {
      return localStorage.getItem('lm_install_dismissed') === '1';
    } catch {
      return false;
    }
  });

  const standalone = isStandaloneMode();
  const isIos = isIosDevice();

  useEffect(() => {
    const handler = (e: Event) => {
      e.preventDefault();
      setDeferredPrompt(e as BeforeInstallPromptEvent);
    };
    window.addEventListener('beforeinstallprompt', handler);
    return () => window.removeEventListener('beforeinstallprompt', handler);
  }, []);

  if (standalone || dismissed) return null;
  if (!deferredPrompt && !isIos) return null;

  const handleInstall = async () => {
    if (deferredPrompt) {
      await deferredPrompt.prompt();
      const choice = await deferredPrompt.userChoice;
      if (choice.outcome === 'accepted') {
        setDeferredPrompt(null);
      }
      return;
    }
    if (isIos) {
      setShowIosGuide((v) => !v);
    }
  };

  const handleDismiss = () => {
    setDismissed(true);
    try {
      localStorage.setItem('lm_install_dismissed', '1');
    } catch {
      // ignore
    }
  };

  return (
    <div className="no-print mb-4 rounded-xl border border-[var(--border-strong)] bg-[var(--bg-surface)] px-4 py-3 flex flex-col gap-2">
      <div className="flex items-center justify-between gap-3">
        <div className="flex items-center gap-3 min-w-0">
          <div className="w-9 h-9 rounded-lg bg-[var(--accent-soft)] text-[var(--accent)] flex items-center justify-center shrink-0">
            <Smartphone className="w-4 h-4" strokeWidth={1.75} />
          </div>
          <div className="min-w-0">
            <div className="text-sm font-medium text-[var(--text-primary)] truncate">
              Install Lokesh Motors App
            </div>
            <div className="text-xs text-[var(--text-secondary)]">
              Add to your home screen or desktop for full-screen standalone access
            </div>
          </div>
        </div>
        <div className="flex items-center gap-2 shrink-0">
          <button type="button" onClick={handleInstall} className="btn-primary text-xs min-h-[34px] px-3">
            <Download className="w-3.5 h-3.5" strokeWidth={1.75} />
            {isIos ? 'How to Install' : 'Install'}
          </button>
          <button
            type="button"
            onClick={handleDismiss}
            className="text-[var(--text-muted)] hover:text-[var(--text-primary)] bg-transparent border-0 p-1 cursor-pointer"
            aria-label="Dismiss install banner"
          >
            <X className="w-4 h-4" strokeWidth={1.5} />
          </button>
        </div>
      </div>
      {showIosGuide ? (
        <div className="text-xs text-[var(--text-secondary)] border-t border-[var(--border-hairline)] pt-2">
          In Safari on iPhone or iPad, tap the <strong>Share</strong> icon and choose{' '}
          <strong>Add to Home Screen</strong>.
        </div>
      ) : null}
    </div>
  );
}
