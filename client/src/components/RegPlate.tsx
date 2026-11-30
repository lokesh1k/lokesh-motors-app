import React from 'react';

export function RegPlate({
  number,
  size = 'sm',
}: {
  number: string | null | undefined;
  size?: 'xs' | 'sm' | 'md';
}) {
  if (!number) return <span className="text-[var(--text-muted)]">—</span>;
  const sizeClass =
    size === 'xs'
      ? 'text-[11px] px-1.5 py-0.5'
      : size === 'md'
        ? 'text-sm px-2.5 py-1'
        : 'text-xs px-2 py-0.5';

  return (
    <span
      className={`inline-flex items-center font-mono-num font-medium tracking-wider rounded border ${sizeClass}`}
      style={{
        backgroundColor: 'var(--plate-bg)',
        borderColor: 'var(--plate-border)',
        color: 'var(--plate-ink)',
      }}
    >
      {number}
    </span>
  );
}
