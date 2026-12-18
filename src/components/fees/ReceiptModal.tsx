import { Modal } from '../ui/Modal';
import { Button } from '../ui/Button';
import { formatMoney } from '../../lib/money';
import { formatDate, monthLabel, todayISO } from '../../lib/date';
import { METHOD_LABEL } from '../ui/Badge';
import type { AppSettings, Payment, Student } from '../../lib/types';

export function ReceiptModal({
  open,
  onClose,
  student,
  month,
  amountDue,
  payments,
  settings,
  className,
  batchName,
}: {
  open: boolean;
  onClose: () => void;
  student: Student | null;
  month: string;
  amountDue: number;
  payments: Payment[];
  settings: AppSettings | null;
  className?: string;
  batchName?: string;
}) {
  const total = payments.reduce((sum, payment) => sum + payment.amount, 0);
  const balance = Math.max(0, amountDue - total);
  const receiptNo = payments[0]?.receiptNo ?? '—';

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Payment receipt"
      description="Print or save as PDF for the guardian."
      size="md"
      footer={
        <>
          <Button onClick={onClose}>Close</Button>
          <Button variant="primary" onClick={() => window.print()}>
            Print receipt
          </Button>
        </>
      }
    >
      <div id="receipt-print" className="rounded-lg border border-line p-5">
        <div className="flex items-start justify-between gap-4">
          <div>
            <p className="text-base font-semibold text-ink">
              {settings?.instituteName || settings?.tutorName || 'Tuition receipt'}
            </p>
            {settings?.phone ? <p className="text-xs text-muted">{settings.phone}</p> : null}
            {settings?.instituteName && settings?.tutorName ? (
              <p className="text-xs text-muted">Tutor: {settings.tutorName}</p>
            ) : null}
          </div>
          <div className="text-right">
            <p className="text-[11px] font-semibold uppercase tracking-wide text-muted">Receipt</p>
            <p className="num text-sm font-semibold text-ink">{receiptNo}</p>
            <p className="text-[11px] text-muted">Issued {formatDate(todayISO())}</p>
          </div>
        </div>

        <dl className="mt-5 grid grid-cols-2 gap-x-4 gap-y-2 border-t border-line pt-4 text-[13px]">
          <div>
            <dt className="text-[11px] uppercase tracking-wide text-muted">Student</dt>
            <dd className="font-medium text-ink">{student?.name ?? '—'}</dd>
          </div>
          <div>
            <dt className="text-[11px] uppercase tracking-wide text-muted">Student ID</dt>
            <dd className="num text-ink-soft">{student?.code ?? '—'}</dd>
          </div>
          <div>
            <dt className="text-[11px] uppercase tracking-wide text-muted">Class / batch</dt>
            <dd className="text-ink-soft">
              {[className, batchName].filter(Boolean).join(' · ') || '—'}
            </dd>
          </div>
          <div>
            <dt className="text-[11px] uppercase tracking-wide text-muted">Fee month</dt>
            <dd className="text-ink-soft">{monthLabel(month)}</dd>
          </div>
        </dl>

        <table className="mt-4 w-full border-collapse text-[13px]">
          <thead>
            <tr className="border-y border-line text-left text-[11px] uppercase tracking-wide text-muted">
              <th className="py-1.5 font-medium">Date</th>
              <th className="py-1.5 font-medium">Method</th>
              <th className="py-1.5 text-right font-medium">Amount</th>
            </tr>
          </thead>
          <tbody>
            {payments.length === 0 ? (
              <tr>
                <td colSpan={3} className="py-2 text-muted">
                  No payments recorded yet.
                </td>
              </tr>
            ) : (
              payments.map((payment) => (
                <tr key={payment.id} className="border-b border-line/70">
                  <td className="py-1.5 text-ink-soft">{formatDate(payment.paidAt)}</td>
                  <td className="py-1.5 text-ink-soft">
                    {METHOD_LABEL[payment.method]}
                    {payment.note ? <span className="text-muted"> · {payment.note}</span> : null}
                  </td>
                  <td className="num py-1.5 text-right text-ink">{formatMoney(payment.amount)}</td>
                </tr>
              ))
            )}
          </tbody>
        </table>

        <div className="mt-4 space-y-1.5 border-t border-line pt-3 text-[13px]">
          <div className="flex justify-between text-muted">
            <span>Monthly fee</span>
            <span className="num">{formatMoney(amountDue)}</span>
          </div>
          <div className="flex justify-between text-muted">
            <span>Paid this month</span>
            <span className="num">{formatMoney(total)}</span>
          </div>
          <div className="flex justify-between text-sm font-semibold">
            <span className="text-ink">Balance</span>
            <span className={balance > 0 ? 'num text-danger' : 'num text-brand'}>
              {formatMoney(balance)}
            </span>
          </div>
        </div>

        <p className="mt-4 text-[11px] leading-relaxed text-muted">
          This receipt was generated from local records in the tutor's browser. Keep the exported
          backup safe if you need a permanent copy.
        </p>
      </div>
    </Modal>
  );
}
