import { useEffect, useMemo, useState } from 'react';
import { Modal } from '../ui/Modal';
import { Button } from '../ui/Button';
import { SelectField, TextField } from '../ui/Field';
import { formatMoney, parseMoney } from '../../lib/money';
import { monthLabel, todayISO } from '../../lib/date';
import { recordPayment } from '../../lib/repo';
import { useApp } from '../../state/AppContext';
import type { Payment, PaymentMethod } from '../../lib/types';
import { PAYMENT_METHODS } from '../../lib/types';

export function PaymentModal({
  open,
  onClose,
  students,
  studentId,
  month,
  balanceByStudent,
  onRecorded,
}: {
  open: boolean;
  onClose: () => void;
  /** Students already joined with a label (name + class). */
  students: { id: string; label: string; balance: number }[];
  studentId?: string | null;
  month: string;
  balanceByStudent?: Record<string, number>;
  onRecorded?: (payment: Payment) => void;
}) {
  const { toast } = useApp();
  const [form, setForm] = useState({
    studentId: studentId ?? '',
    amount: '',
    method: 'cash' as PaymentMethod,
    paidAt: todayISO(),
    note: '',
  });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const selected = useMemo(
    () => students.find((row) => row.id === form.studentId),
    [students, form.studentId],
  );
  const balance = selected?.balance ?? 0;

  useEffect(() => {
    if (!open) return;
    const target = studentId ?? students[0]?.id ?? '';
    const targetBalance = target ? (balanceByStudent?.[target] ?? students.find((row) => row.id === target)?.balance ?? 0) : 0;
    setForm((previous) => ({
      ...previous,
      studentId: target,
      amount: targetBalance > 0 ? String(targetBalance) : previous.amount,
      paidAt: todayISO(),
    }));
    setError(null);
    // Only re-seed when the modal opens or the target student changes.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, studentId]);

  const submit = async () => {
    setError(null);
    const amount = parseMoney(form.amount);
    if (!form.studentId) {
      setError('Choose a student.');
      return;
    }
    if (amount <= 0) {
      setError('Enter an amount greater than zero.');
      return;
    }
    setBusy(true);
    try {
      const payment = await recordPayment({
        studentId: form.studentId,
        month,
        amount,
        method: form.method,
        paidAt: form.paidAt,
        note: form.note,
      });
      toast(`${formatMoney(amount)} recorded for ${selected?.label ?? 'student'}.`);
      onRecorded?.(payment);
      onClose();
    } catch (caught) {
      const message = caught instanceof Error ? caught.message : 'Could not save the payment.';
      setError(message);
      toast(message, 'error');
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Record a payment"
      description={`This payment is applied to ${monthLabel(month)}. Previous payments stay unchanged.`}
      footer={
        <>
          <Button onClick={onClose} disabled={busy}>
            Cancel
          </Button>
          <Button variant="primary" onClick={submit} disabled={busy} data-autofocus>
            {busy ? 'Saving…' : 'Save payment'}
          </Button>
        </>
      }
    >
      <div className="space-y-3.5">
        <SelectField
          label="Student"
          value={form.studentId}
          onChange={(event) => {
            const id = event.target.value;
            const row = students.find((candidate) => candidate.id === id);
            setForm((previous) => ({
              ...previous,
              studentId: id,
              amount: row && row.balance > 0 ? String(row.balance) : previous.amount,
            }));
          }}
        >
          <option value="">Select a student…</option>
          {students.map((row) => (
            <option key={row.id} value={row.id}>
              {row.label}
            </option>
          ))}
        </SelectField>

        {selected ? (
          <div className="flex items-center justify-between rounded-lg border border-line bg-neutral-50/70 px-3 py-2 text-[13px]">
            <span className="text-muted">Outstanding for {monthLabel(month)}</span>
            <span className="num font-semibold text-ink">{formatMoney(balance)}</span>
          </div>
        ) : null}

        <div className="grid grid-cols-2 gap-3">
          <TextField
            label="Amount (৳)"
            inputMode="decimal"
            value={form.amount}
            onChange={(event) => setForm((previous) => ({ ...previous, amount: event.target.value }))}
            hint={balance > 0 ? `Balance ${formatMoney(balance)}` : undefined}
          />
          <TextField
            label="Payment date"
            type="date"
            value={form.paidAt}
            max={todayISO()}
            onChange={(event) => setForm((previous) => ({ ...previous, paidAt: event.target.value }))}
          />
        </div>

        <SelectField
          label="Method"
          value={form.method}
          onChange={(event) =>
            setForm((previous) => ({ ...previous, method: event.target.value as PaymentMethod }))
          }
        >
          {PAYMENT_METHODS.map((method) => (
            <option key={method.value} value={method.value}>
              {method.label}
            </option>
          ))}
        </SelectField>

        <TextField
          label="Note (optional)"
          value={form.note}
          placeholder="e.g. bKash TrxID 8F2K9L"
          onChange={(event) => setForm((previous) => ({ ...previous, note: event.target.value }))}
        />

        <div className="flex flex-wrap gap-1.5">
          {[0.5, 1].map((fraction) =>
            balance > 0 ? (
              <button
                key={fraction}
                type="button"
                onClick={() =>
                  setForm((previous) => ({
                    ...previous,
                    amount: String(Math.round(balance * fraction)),
                  }))
                }
                className="rounded-md border border-line px-2 py-1 text-[11px] font-medium text-ink-soft hover:bg-neutral-50"
              >
                {fraction === 1 ? 'Full balance' : 'Half'} · {formatMoney(Math.round(balance * fraction))}
              </button>
            ) : null,
          )}
        </div>

        {error ? (
          <p className="rounded-md bg-danger-soft px-2.5 py-2 text-[13px] text-danger" role="alert">
            {error}
          </p>
        ) : null}
      </div>
    </Modal>
  );
}
