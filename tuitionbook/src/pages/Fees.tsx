import { useMemo, useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import {
  AlertCircle,
  BellRing,
  CheckCircle2,
  Download,
  FileText,
  RefreshCw,
  Search,
  Trash2,
  Wallet,
} from 'lucide-react';
import { PageHeader } from '../components/ui/PageHeader';
import { Card, CardHeader } from '../components/ui/Card';
import { Button } from '../components/ui/Button';
import { Input, Select } from '../components/ui/Field';
import { Badge, MethodBadge, PaymentStatusBadge } from '../components/ui/Badge';
import { EmptyState } from '../components/ui/EmptyState';
import { ConfirmDialog } from '../components/ui/ConfirmDialog';
import { Modal } from '../components/ui/Modal';
import { StatCard } from '../components/ui/StatCard';
import { PaymentModal } from '../components/fees/PaymentModal';
import { ReceiptModal } from '../components/fees/ReceiptModal';
import { ReminderPanel } from '../components/fees/ReminderPanel';
import { useApp } from '../state/AppContext';
import { usePersistentState } from '../hooks/usePersistentState';
import { db } from '../lib/db';
import { deletePayment, ensureInvoicesForMonth } from '../lib/repo';
import { buildStudentRows } from '../lib/selectors';
import { methodTotals, totals } from '../lib/fees';
import { formatMoney } from '../lib/money';
import { formatDate, monthLabel, monthRange } from '../lib/date';
import { downloadFile, toCsv, toExcelXml } from '../lib/csv';
import type { PaymentStatus } from '../lib/types';

type FeeFilter = 'all' | PaymentStatus;

export default function Fees() {
  const { month, settings, toast } = useApp();
  const [search, setSearch] = usePersistentState('hishab:fees:search', '');
  const [statusFilter, setStatusFilter] = usePersistentState<FeeFilter>('hishab:fees:status', 'all');
  const [paymentFor, setPaymentFor] = useState<string | null>(null);
  const [receiptFor, setReceiptFor] = useState<string | null>(null);
  const [reminderFor, setReminderFor] = useState<string | null>(null);
  const [deletePaymentId, setDeletePaymentId] = useState<string | null>(null);
  const [generating, setGenerating] = useState(false);
  const [paymentScope, setPaymentScope] = usePersistentState<'month' | 'all'>(
    'hishab:fees:scope',
    'month',
  );

  const data = useLiveQuery(async () => {
    const [students, classes, batches, invoices, payments] = await Promise.all([
      db.students.toArray(),
      db.classes.toArray(),
      db.batches.toArray(),
      db.invoices.toArray(),
      db.payments.toArray(),
    ]);
    return { students, classes, batches, invoices, payments };
  }, []);

  const rows = useMemo(() => {
    if (!data) return [];
    return buildStudentRows({
      students: data.students,
      classes: data.classes,
      batches: data.batches,
      invoices: data.invoices,
      payments: data.payments,
      month,
      overdueAfterDay: settings?.overdueAfterDay ?? 10,
    }).filter((row) => row.student.status === 'active');
  }, [data, month, settings?.overdueAfterDay]);

  const filtered = useMemo(() => {
    const query = search.trim().toLowerCase();
    return rows.filter((row) => {
      if (statusFilter !== 'all' && row.status !== statusFilter) return false;
      if (!query) return true;
      return (
        row.student.name.toLowerCase().includes(query) ||
        row.student.code.toLowerCase().includes(query) ||
        row.student.guardianPhone.includes(query)
      );
    });
  }, [rows, search, statusFilter]);

  const summary = totals(rows);
  const { start, end } = monthRange(month);
  const monthPayments = useMemo(
    () =>
      (data?.payments ?? [])
        .filter((payment) => payment.paidAt >= start && payment.paidAt <= end)
        .sort((a, b) => b.paidAt.localeCompare(a.paidAt) || b.createdAt - a.createdAt),
    [data?.payments, start, end],
  );
  const allPayments = useMemo(
    () =>
      [...(data?.payments ?? [])].sort(
        (a, b) => b.paidAt.localeCompare(a.paidAt) || b.createdAt - a.createdAt,
      ),
    [data?.payments],
  );
  const visiblePayments = paymentScope === 'month' ? monthPayments : allPayments;
  const byMethod = methodTotals(monthPayments);
  const lifetimeArrears = rows.reduce((sum, row) => sum + row.lifetimeBalance, 0);

  const studentOptions = useMemo(
    () =>
      rows
        .map((row) => ({
          id: row.student.id,
          label: `${row.student.name} · ${row.className === '—' ? 'No class' : row.className}`,
          balance: row.balance,
        }))
        .sort((a, b) => a.label.localeCompare(b.label)),
    [rows],
  );

  const receiptRow = rows.find((row) => row.student.id === receiptFor) ?? null;
  const reminderRow = rows.find((row) => row.student.id === reminderFor) ?? null;
  const paymentToDelete = allPayments.find((payment) => payment.id === deletePaymentId) ?? null;

  const generate = async () => {
    setGenerating(true);
    try {
      const result = await ensureInvoicesForMonth(month);
      toast(
        result.created === 0
          ? `Every active student already has a ${monthLabel(month)} fee record.`
          : `Created ${result.created} fee record${result.created === 1 ? '' : 's'} for ${monthLabel(month)}.`,
        result.created === 0 ? 'info' : 'success',
      );
    } catch (error) {
      toast(error instanceof Error ? error.message : 'Could not generate fee records.', 'error');
    } finally {
      setGenerating(false);
    }
  };

  const exportSheet = (format: 'csv' | 'excel') => {
    const header = ['Student ID', 'Name', 'Class', 'Batch', 'Fee', 'Paid', 'Balance', 'Status'];
    const body = filtered.map((row) => [
      row.student.code,
      row.student.name,
      row.className,
      row.batchName,
      row.due,
      row.paid,
      row.balance,
      row.status,
    ]);
    const filename = `fees-${month}`;
    if (format === 'csv') {
      downloadFile(`${filename}.csv`, toCsv([header, ...body]), 'text/csv;charset=utf-8');
    } else {
      downloadFile(
        `${filename}.xls`,
        toExcelXml([{ name: monthLabel(month), rows: [header, ...body] }]),
        'application/vnd.ms-excel',
      );
    }
    toast(`Fee sheet exported for ${monthLabel(month)}.`);
  };

  if (!data) return <div className="h-64 animate-pulse rounded-xl border border-line bg-surface" />;

  return (
    <div>
      <PageHeader
        title="Fees & payments"
        description={`Monthly fee records for ${monthLabel(month)}. Payments are never overwritten — every receipt is kept.`}
        actions={
          <>
            <Button size="sm" onClick={generate} disabled={generating}>
              <RefreshCw className={`size-3.5 ${generating ? 'animate-spin' : ''}`} aria-hidden />
              Generate fees
            </Button>
            <Button size="sm" onClick={() => exportSheet('csv')}>
              <Download className="size-3.5" aria-hidden />
              CSV
            </Button>
            <Button size="sm" onClick={() => exportSheet('excel')}>
              Excel
            </Button>
            <Button
              size="sm"
              variant="primary"
              onClick={() => setPaymentFor('')}
              disabled={!studentOptions.length}
            >
              <Wallet className="size-3.5" aria-hidden />
              Record payment
            </Button>
          </>
        }
      />

      <div className="grid grid-cols-2 gap-2.5 sm:gap-3 lg:grid-cols-4">
        <StatCard
          label="Expected fees"
          value={formatMoney(summary.expected)}
          hint={`${summary.paidCount + summary.partialCount + summary.unpaidCount + summary.overdueCount} fee records`}
          tone="neutral"
        />
        <StatCard
          label="Collected"
          value={formatMoney(summary.collected)}
          hint={`Cash ${formatMoney(byMethod.cash ?? 0)} · bKash ${formatMoney(byMethod.bkash ?? 0)}`}
          tone="green"
          icon={CheckCircle2}
        />
        <StatCard
          label={`Due in ${monthLabel(month)}`}
          value={formatMoney(summary.outstanding)}
          hint={`${summary.partialCount} partial · ${summary.unpaidCount} unpaid`}
          tone={summary.outstanding > 0 ? 'amber' : 'green'}
        />
        <StatCard
          label="Overdue students"
          value={summary.overdueCount}
          hint={`Arrears across all months: ${formatMoney(lifetimeArrears)}`}
          tone={summary.overdueCount ? 'red' : 'green'}
          icon={AlertCircle}
        />
      </div>

      <Card className="mt-3">
        <CardHeader
          title={`Fee sheet · ${monthLabel(month)}`}
          subtitle="Adjust a student's monthly fee in the spreadsheet — old fee records keep their original amount."
          action={
            <div className="flex items-center gap-1.5">
              <div className="relative">
                <Search className="pointer-events-none absolute left-2 top-1/2 size-3.5 -translate-y-1/2 text-neutral-400" aria-hidden />
                <Input
                  aria-label="Search fee sheet"
                  placeholder="Search student…"
                  value={search}
                  onChange={(event) => setSearch(event.target.value)}
                  className="h-8 w-[170px] pl-7 text-[13px]"
                />
              </div>
              <Select
                aria-label="Filter by status"
                value={statusFilter}
                onChange={(event) => setStatusFilter(event.target.value as FeeFilter)}
                className="h-8 w-auto text-[13px]"
              >
                <option value="all">Any status</option>
                <option value="paid">Paid</option>
                <option value="partial">Partial</option>
                <option value="unpaid">Unpaid</option>
                <option value="overdue">Overdue</option>
              </Select>
            </div>
          }
        />
        {rows.length === 0 ? (
          <EmptyState
            icon={Wallet}
            title="No active students"
            description="Add students in the spreadsheet and their monthly fee records will appear here automatically."
          />
        ) : filtered.length === 0 ? (
          <EmptyState
            icon={Search}
            title="No rows match"
            description="Clear the search or change the status filter."
            action={
              <Button
                onClick={() => {
                  setSearch('');
                  setStatusFilter('all');
                }}
              >
                Clear filters
              </Button>
            }
          />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[860px] text-[13px]">
              <thead className="bg-neutral-50 text-left text-[11px] uppercase tracking-wide text-muted">
                <tr>
                  <th className="px-3 py-2 font-medium">Student</th>
                  <th className="px-3 py-2 font-medium">Class / batch</th>
                  <th className="px-3 py-2 text-right font-medium">Fee</th>
                  <th className="px-3 py-2 text-right font-medium">Paid</th>
                  <th className="px-3 py-2 text-right font-medium">Balance</th>
                  <th className="px-3 py-2 font-medium">Status</th>
                  <th className="px-3 py-2 text-right font-medium">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-line">
                {filtered.map((row) => (
                  <tr key={row.student.id} className="hover:bg-neutral-50/60">
                    <td className="px-3 py-2">
                      <div className="font-medium text-ink">{row.student.name}</div>
                      <div className="num text-[11px] text-muted">{row.student.code}</div>
                    </td>
                    <td className="px-3 py-2 text-ink-soft">
                      {row.className}
                      {row.batchName !== '—' ? <span className="text-muted"> · {row.batchName}</span> : null}
                    </td>
                    <td className="num px-3 py-2 text-right text-ink">{formatMoney(row.due)}</td>
                    <td className="num px-3 py-2 text-right text-ink-soft">{formatMoney(row.paid)}</td>
                    <td
                      className={`num px-3 py-2 text-right font-medium ${
                        row.balance > 0 ? 'text-danger' : 'text-muted'
                      }`}
                    >
                      {formatMoney(row.balance)}
                    </td>
                    <td className="px-3 py-2">
                      <PaymentStatusBadge status={row.status} />
                    </td>
                    <td className="px-3 py-2">
                      <div className="flex items-center justify-end gap-1">
                        <Button size="sm" variant="secondary" onClick={() => setPaymentFor(row.student.id)}>
                          Pay
                        </Button>
                        <Button
                          size="icon-sm"
                          variant="ghost"
                          title="Receipt"
                          aria-label={`Receipt for ${row.student.name}`}
                          disabled={row.monthPayments.length === 0}
                          onClick={() => setReceiptFor(row.student.id)}
                        >
                          <FileText className="size-3.5" aria-hidden />
                        </Button>
                        <Button
                          size="icon-sm"
                          variant="ghost"
                          title="Payment reminder"
                          aria-label={`Reminder for ${row.student.name}`}
                          onClick={() => setReminderFor(row.student.id)}
                        >
                          <BellRing className="size-3.5" aria-hidden />
                        </Button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>

      <Card className="mt-3">
        <CardHeader
          title={
            paymentScope === 'month'
              ? `Payments received in ${monthLabel(month)}`
              : 'Complete payment history'
          }
          subtitle={`${visiblePayments.length} payment${visiblePayments.length === 1 ? '' : 's'} · ${formatMoney(
            visiblePayments.reduce((sum, payment) => sum + payment.amount, 0),
          )} total`}
          action={
            <div className="flex items-center gap-1.5">
              {paymentScope === 'month' && Object.keys(byMethod).length ? (
                <div className="hidden flex-wrap items-center gap-1.5 sm:flex">
                  {Object.entries(byMethod).map(([method, amount]) => (
                    <Badge key={method} tone="neutral">
                      {method} {formatMoney(amount)}
                    </Badge>
                  ))}
                </div>
              ) : null}
              <Select
                aria-label="Payment history range"
                value={paymentScope}
                onChange={(event) => setPaymentScope(event.target.value as 'month' | 'all')}
                className="h-8 w-auto text-[12px]"
              >
                <option value="month">This month</option>
                <option value="all">All time</option>
              </Select>
            </div>
          }
        />
        {visiblePayments.length === 0 ? (
          <EmptyState
            icon={Wallet}
            title="No payments this month"
            description="Use “Record payment” to log cash, bKash, Nagad or a bank transfer. A receipt is generated automatically."
          />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[720px] text-[13px]">
              <thead className="bg-neutral-50 text-left text-[11px] uppercase tracking-wide text-muted">
                <tr>
                  <th className="px-3 py-2 font-medium">Receipt</th>
                  <th className="px-3 py-2 font-medium">Student</th>
                  <th className="px-3 py-2 font-medium">Date</th>
                  <th className="px-3 py-2 font-medium">Method</th>
                  <th className="px-3 py-2 font-medium">Note</th>
                  <th className="px-3 py-2 text-right font-medium">Amount</th>
                  <th className="px-3 py-2" />
                </tr>
              </thead>
              <tbody className="divide-y divide-line">
                {visiblePayments.slice(0, 200).map((payment) => {
                  const student = data.students.find((row) => row.id === payment.studentId);
                  return (
                    <tr key={payment.id}>
                      <td className="num px-3 py-2 text-muted">{payment.receiptNo}</td>
                      <td className="px-3 py-2 text-ink-soft">{student?.name ?? 'Deleted student'}</td>
                      <td className="px-3 py-2 text-ink-soft">{formatDate(payment.paidAt)}</td>
                      <td className="px-3 py-2">
                        <MethodBadge method={payment.method} />
                      </td>
                      <td className="px-3 py-2 text-muted">{payment.note || '—'}</td>
                      <td className="num px-3 py-2 text-right font-medium text-ink">
                        {formatMoney(payment.amount)}
                      </td>
                      <td className="px-3 py-2 text-right">
                        <div className="flex justify-end gap-1">
                          <Button
                            size="icon-sm"
                            variant="ghost"
                            aria-label="View receipt"
                            title="View receipt"
                            onClick={() => {
                              if (student) setReceiptFor(student.id);
                              else toast('That student no longer exists.', 'error');
                            }}
                          >
                            <FileText className="size-3.5" aria-hidden />
                          </Button>
                          <Button
                            size="icon-sm"
                            variant="ghost"
                            aria-label="Delete payment"
                            title="Delete payment"
                            onClick={() => setDeletePaymentId(payment.id)}
                          >
                            <Trash2 className="size-3.5" aria-hidden />
                          </Button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </Card>

      <PaymentModal
        open={paymentFor !== null}
        onClose={() => setPaymentFor(null)}
        students={studentOptions}
        studentId={paymentFor || null}
        month={month}
        balanceByStudent={Object.fromEntries(rows.map((row) => [row.student.id, row.balance]))}
      />

      <ReceiptModal
        open={Boolean(receiptRow)}
        onClose={() => setReceiptFor(null)}
        student={receiptRow?.student ?? null}
        month={month}
        amountDue={receiptRow?.due ?? 0}
        payments={receiptRow?.monthPayments ?? []}
        settings={settings}
        className={receiptRow?.className}
        batchName={receiptRow?.batchName}
      />

      <Modal
        open={Boolean(reminderRow)}
        onClose={() => setReminderFor(null)}
        title={reminderRow ? `Remind ${reminderRow.student.name}` : 'Reminder'}
        description="Edit the message, then open WhatsApp or your SMS app. Sending stays in your hands."
        size="md"
      >
        {reminderRow ? (
          <ReminderPanel
            student={reminderRow.student}
            className={reminderRow.className}
            month={month}
            outstanding={reminderRow.lifetimeBalance || reminderRow.balance}
          />
        ) : null}
      </Modal>

      <ConfirmDialog
        open={Boolean(paymentToDelete)}
        onClose={() => setDeletePaymentId(null)}
        danger
        title="Delete this payment?"
        confirmLabel="Delete payment"
        body={
          <>
            {paymentToDelete ? (
              <>
                <strong>{formatMoney(paymentToDelete.amount)}</strong> recorded on{' '}
                {formatDate(paymentToDelete.paidAt)} will be removed and the balance will go back up.
                Other payments are not affected.
              </>
            ) : null}
          </>
        }
        onConfirm={async () => {
          if (!paymentToDelete) return;
          try {
            await deletePayment(paymentToDelete.id);
            toast('Payment deleted.');
          } catch (error) {
            toast(error instanceof Error ? error.message : 'Could not delete the payment.', 'error');
          }
        }}
      />
    </div>
  );
}
