import type { ComponentType, ReactNode } from 'react';
import clsx from 'clsx';

export function StatCard({
  label,
  value,
  hint,
  icon: Icon,
  tone = 'neutral',
  footer,
}: {
  label: string;
  value: ReactNode;
  hint?: ReactNode;
  icon?: ComponentType<{ className?: string }>;
  tone?: 'neutral' | 'green' | 'red' | 'amber';
  footer?: ReactNode;
}) {
  const toneClass = {
    neutral: 'text-ink',
    green: 'text-success',
    red: 'text-danger',
    amber: 'text-warn',
  }[tone];

  const iconClass = {
    neutral: 'bg-neutral-100 text-ink-soft',
    green: 'bg-success-soft text-success',
    red: 'bg-danger-soft text-danger',
    amber: 'bg-warn-soft text-warn',
  }[tone];

  return (
    <div className="rounded-xl border border-line bg-surface px-4 py-3.5 card-shadow">
      <div className="flex items-start justify-between gap-3">
        <p className="text-[12px] font-medium text-muted">{label}</p>
        {Icon ? (
          <span className={clsx('flex size-7 items-center justify-center rounded-md', iconClass)}>
            <Icon className="size-4" aria-hidden />
          </span>
        ) : null}
      </div>
      <p className={clsx('num mt-1.5 text-[22px] font-semibold leading-tight tracking-[-0.02em]', toneClass)}>
        {value}
      </p>
      {hint ? <p className="mt-1 text-[11px] leading-snug text-muted">{hint}</p> : null}
      {footer}
    </div>
  );
}
