import React, { useEffect, useState } from 'react';
import { ExternalLink, MessageCircle, X } from 'lucide-react';
import { buildWhatsAppUrl } from '../lib/whatsapp';

export function WhatsAppModal({
  open,
  customerName,
  mobile,
  initialMessage,
  title = 'Review WhatsApp Message',
  onClose,
}: {
  open: boolean;
  customerName: string;
  mobile: string;
  initialMessage: string;
  title?: string;
  onClose: () => void;
}) {
  const [message, setMessage] = useState(initialMessage);

  useEffect(() => {
    if (open) {
      setMessage(initialMessage);
    }
  }, [open, initialMessage]);

  if (!open) return null;

  const handleOpenWhatsApp = () => {
    const url = buildWhatsAppUrl(mobile, message);
    window.open(url, '_blank', 'noopener,noreferrer');
    onClose();
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/55">
      <div className="surface-card max-w-lg w-full p-5 shadow-2xl">
        <div className="flex items-center justify-between gap-3 pb-3 border-b border-[var(--border-hairline)]">
          <div className="flex items-center gap-2">
            <MessageCircle className="w-5 h-5 text-emerald-600 dark:text-emerald-400" strokeWidth={1.75} />
            <h3 className="text-base font-semibold text-[var(--text-primary)] m-0">{title}</h3>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="text-[var(--text-muted)] hover:text-[var(--text-primary)] bg-transparent border-0 p-1 cursor-pointer"
          >
            <X className="w-4 h-4" strokeWidth={1.5} />
          </button>
        </div>

        <div className="mt-4 space-y-3">
          <div className="flex items-center justify-between text-xs text-[var(--text-secondary)]">
            <span>
              Recipient: <strong className="text-[var(--text-primary)]">{customerName}</strong>
            </span>
            <span className="font-mono-num">{mobile}</span>
          </div>

          <div>
            <label className="block text-xs font-medium text-[var(--text-secondary)] mb-1.5">
              Message preview (editable before sending)
            </label>
            <textarea
              value={message}
              onChange={(e) => setMessage(e.target.value)}
              rows={9}
              className="input-control font-sans leading-relaxed resize-y"
            />
          </div>

          <p className="text-xs text-[var(--text-muted)] m-0">
            Nothing is sent automatically. Clicking Send opens WhatsApp with this message pre-filled so you can confirm and press send.
          </p>
        </div>

        <div className="mt-5 flex items-center justify-end gap-2">
          <button type="button" onClick={onClose} className="btn-secondary">
            Cancel
          </button>
          <button
            type="button"
            onClick={handleOpenWhatsApp}
            disabled={!mobile || !message.trim()}
            className="btn-primary"
          >
            <ExternalLink className="w-4 h-4" strokeWidth={1.75} />
            Open WhatsApp to Send
          </button>
        </div>
      </div>
    </div>
  );
}
