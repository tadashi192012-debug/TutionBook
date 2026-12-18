import type { ReactNode } from 'react';
import clsx from 'clsx';
import type { PaymentMethod, PaymentStatus } from '../../lib/types';

const styles = {
  neutral: 'bg-neutral-100 text-ink-soft border-neutral-200',
  green: 'bg-success-soft text-success border-success/25',
  amber: 'bg-warn-soft text-warn border-warn/30',
  red: 'bg-danger-soft text-danger border-danger/30',
  blue: 'bg-accent-soft text-accent border-accent/25',
};

type Tone = keyof typeof styles;

export function Badge({
  children,
  tone = 'neutral',
  className,
  dot = false,
}: {
  children: ReactNode;
  tone?: Tone;
  className?: string;
  dot?: boolean;
}) {
  return (
    <span
      className={clsx(
        'inline-flex items-center gap-1.5 rounded-md border px-1.5 py-0.5 text-[11px] font-medium leading-5',
        styles[tone],
        className,
      )}
    >
      {dot ? <span className="size-1.5 rounded-full bg-current" aria-hidden /> : null}
      {children}
    </span>
  );
}

const statusTone: Record<PaymentStatus, Tone> = {
  paid: 'green',
  partial: 'amber',
  unpaid: 'neutral',
  overdue: 'red',
};

const statusLabel: Record<PaymentStatus, string> = {
  paid: 'Paid',
  partial: 'Partial',
  unpaid: 'Unpaid',
  overdue: 'Overdue',
};

export function PaymentStatusBadge({ status }: { status: PaymentStatus }) {
  return (
    <Badge tone={statusTone[status]} dot>
      {statusLabel[status]}
    </Badge>
  );
}

export const METHOD_LABEL: Record<PaymentMethod, string> = {
  cash: 'Cash',
  bkash: 'bKash',
  nagad: 'Nagad',
  bank: 'Bank',
};

export function MethodBadge({ method }: { method: PaymentMethod }) {
  return <Badge tone={method === 'cash' ? 'neutral' : 'blue'}>{METHOD_LABEL[method]}</Badge>;
}
