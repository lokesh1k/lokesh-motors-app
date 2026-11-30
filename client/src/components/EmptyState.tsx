import React from 'react';
import type { LucideIcon } from 'lucide-react';

export function EmptyState({
  icon: Icon,
  title,
  description,
  action,
}: {
  icon: LucideIcon;
  title: string;
  description: string;
  action?: React.ReactNode;
}) {
  return (
    <div className="surface-card p-8 sm:p-10 text-center flex flex-col items-center justify-center gap-3">
      <div className="w-11 h-11 rounded-xl bg-[var(--bg-subtle)] border border-[var(--border-hairline)] flex items-center justify-center text-[var(--text-muted)]">
        <Icon className="w-5 h-5" strokeWidth={1.5} />
      </div>
      <div className="max-w-sm">
        <h3 className="text-base font-medium text-[var(--text-primary)] m-0">{title}</h3>
        <p className="text-sm text-[var(--text-secondary)] mt-1 mb-0">{description}</p>
      </div>
      {action ? <div className="mt-2">{action}</div> : null}
    </div>
  );
}
