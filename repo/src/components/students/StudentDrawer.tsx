import { useEffect, useMemo, useRef, useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import {
  ArrowDown,
  BellRing,
  Check,
  Pencil,
  Phone,
  Trash2,
  Wallet,
  X,
} from 'lucide-react';
import clsx from 'clsx';
import { Drawer } from '../ui/Drawer';
import { Button } from '../ui/Button';
import { Badge, PaymentStatusBadge } from '../ui/Badge';
import { ConfirmDialog } from '../ui/ConfirmDialog';
import { ReminderPanel } from '../fees/ReminderPanel';
import { useApp } from '../../state/AppContext';
import { db } from '../../lib/db';
import { clearMonthPayments, deleteStudents, recordPayment } from '../../lib/repo';
import { buildFeeRow } from '../../lib/fees';
import { invoiceId } from '../../lib/ids';
import { formatMoney } from '../../lib/money';
import { buildReminder } from '../../lib/reminders';
import { buildStudentExamHistory } from '../../lib/examResults';
import { listExams, listFolders } from '../../lib/examRepo';
import {
  currentMonth,
  formatDate,
  monthLabel,
  monthsBetween,
  todayISO,
} from '../../lib/date';
import type { Student } from '../../lib/types';

interface HistoryMonth {
  month: string;
  due: number;
  paid: number;
  balance: number;
  status: 'paid' | 'partial' | 'unpaid' | 'overdue' | 'none';
  invoiceId: string | null;
}

export function StudentDrawer({
  studentId,
  month,
  focusReminder = false,
  onClose,
  onEdit,
  onRecordPayment,
  onDeleted,
}: {
  studentId: string | null;
  month: string;
  /** Scroll straight to the send-message box when the drawer opens. */
  focusReminder?: boolean;
  onClose: () => void;
  onEdit: (student: Student) => void;
  onRecordPayment: (studentId: string) => void;
  onDeleted?: () => void;
}) {
  const { settings, toast } = useApp();
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [busyMonth, setBusyMonth] = useState<string | null>(null);
  const [language, setLanguage] = useState<'en' | 'bn'>(settings?.reminderLanguage ?? 'en');
  const [message, setMessage] = useState('');
  const reminderRef = useRef<HTMLDivElement>(null);

  const data = useLiveQuery(
    async () => {
      if (!studentId) return null;
      const [student, invoices, payments, classes, batches] = await Promise.all([
        db.students.get(studentId),
        db.invoices.where('studentId').equals(studentId).toArray(),
        db.payments.where('studentId').equals(studentId).toArray(),
        db.classes.toArray(),
        db.batches.toArray(),
      ]);
      return { student, invoices, payments, classes, batches };
    },
    [studentId],
  );

  const examHistory = useLiveQuery(async () => {
    if (!studentId) return [];
    const [exams, folders, marks] = await Promise.all([
      listExams(),
      listFolders(),
      db.examMarks.where('studentId').equals(studentId).toArray(),
    ]);
    return buildStudentExamHistory(
      exams,
      marks,
      studentId,
      new Map(folders.map((folder) => [folder.id, folder.name])),
    );
  }, [studentId]);

  const student = data?.student;
  const className = student?.classId
    ? data?.classes.find((row) => row.id === student.classId)?.name
    : undefined;
  const batchName = student?.batchId
    ? data?.batches.find((row) => row.id === student.batchId)?.name
    : undefined;

  const payments = data?.payments ?? [];
  const invoices = data?.invoices ?? [];
  const today = todayISO();
  const thisMonth = currentMonth();

  const paidByInvoice = useMemo(() => {
    const map = new Map<string, number>();
    for (const payment of payments) {
      map.set(payment.invoiceId, (map.get(payment.invoiceId) ?? 0) + payment.amount);
    }
    return map;
  }, [payments]);

  const history = useMemo<HistoryMonth[]>(() => {
    if (!student) return [];
    const start = student.joinDate.slice(0, 7);
    // The full history follows the month chosen in the top calendar, so months
    // ahead of today can still be marked paid or unpaid from here.
    const months = monthsBetween(start, month > thisMonth ? month : thisMonth, 48).reverse();
    return months
      .map((value) => {
        const invoice = invoices.find((row) => row.month === value) ?? null;
        const due = invoice?.amountDue ?? student.monthlyFee;
        const paid = invoice ? (paidByInvoice.get(invoice.id) ?? 0) : 0;
        const balance = Math.max(0, Math.round((due - paid) * 100) / 100);
        let status: HistoryMonth['status'];
        if (due <= 0) status = 'none';
        else if (balance <= 0) status = 'paid';
        else if (value < thisMonth) status = 'overdue';
        else if (value === thisMonth && today.slice(8, 10) > String(settings?.overdueAfterDay ?? 10))
          status = 'overdue';
        else status = paid > 0 ? 'partial' : 'unpaid';
        return {
          month: value,
          due,
          paid,
          balance,
          status,
          invoiceId: invoice?.id ?? null,
        };
      })
      .filter((row) => row.status !== 'none' || row.paid > 0);
  }, [student, invoices, paidByInvoice, month, thisMonth, today, settings?.overdueAfterDay]);

  const currentInvoice = invoices.find((invoice) => invoice.month === month) ?? null;
  const currentPayments = currentInvoice
    ? payments.filter((payment) => payment.invoiceId === currentInvoice.id)
    : [];
  const currentFee = student
    ? buildFeeRow(
        student,
        currentInvoice ?? {
          id: invoiceId(student.id, month),
          studentId: student.id,
          month,
          amountDue: student.monthlyFee,
          createdAt: 0,
          note: '',
        },
        currentPayments,
        settings?.overdueAfterDay ?? 10,
      )
    : null;

  const overdueEntries = history.filter(
    (entry) => entry.month < thisMonth && entry.balance > 0 && entry.due > 0,
  );
  const overdueTotal =
    Math.round(overdueEntries.reduce((sum, entry) => sum + entry.balance, 0) * 100) / 100;
  const totalOutstanding =
    Math.round((overdueTotal + Math.max(0, currentFee?.balance ?? 0)) * 100) / 100;
  const allClear = totalOutstanding <= 0;

  useEffect(() => {
    if (!student) return;
    setMessage(
      buildReminder({
        student,
        guardianName: student.guardianName,
        className: className ?? '',
        month,
        outstanding: totalOutstanding,
        settings: settings ?? {
          id: 'app',
          tutorName: '',
          instituteName: '',
          phone: '',
          overdueAfterDay: 10,
          defaultFee: 0,
          paymentInstructions: '',
          reminderLanguage: 'en',
          lastMonth: '',
          updatedAt: 0,
        },
        language,
      }),
    );
  }, [student, className, month, totalOutstanding, settings, language]);

  // Wait for the drawer to slide in and the message box to render, then jump
  // to it, so the reminder is sent from this exact box.
  useEffect(() => {
    if (!focusReminder || !studentId || !student) return;
    const timer = window.setTimeout(() => {
      reminderRef.current?.scrollIntoView({ behavior: 'auto', block: 'start' });
    }, 320);
    return () => window.clearTimeout(timer);
  }, [focusReminder, studentId, student]);

  if (!studentId) return null;

  const markMonthPaid = async (entry: HistoryMonth) => {
    if (!student) return;
    const amount = entry.balance > 0 ? entry.balance : entry.due;
    if (amount <= 0) {
      toast('Set a monthly fee before marking this month paid.', 'error');
      return;
    }
    setBusyMonth(entry.month);
    try {
      await recordPayment({
        studentId: student.id,
        month: entry.month,
        amount,
        method: 'cash',
      });
    } catch (error) {
      toast(error instanceof Error ? error.message : 'Could not mark this month paid.', 'error');
    } finally {
      setBusyMonth(null);
    }
  };

  // Undo applies straight away — the same one-tap toggle as the home list.
  const unmark = async (entry: HistoryMonth) => {
    if (!student) return;
    setBusyMonth(entry.month);
    try {
      await clearMonthPayments(student.id, entry.month);
    } catch (error) {
      toast(error instanceof Error ? error.message : 'Could not undo this payment.', 'error');
    } finally {
      setBusyMonth(null);
    }
  };

  const scrollToReminder = () => {
    reminderRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  };

  const handleDelete = async () => {
    if (!studentId) return;
    try {
      await deleteStudents([studentId]);
      toast('Student and their records deleted.');
      onDeleted?.();
      onClose();
    } catch (error) {
      toast(error instanceof Error ? error.message : 'Could not delete the student.', 'error');
    }
  };

  return (
    <>
      <Drawer
        open={Boolean(studentId)}
        onClose={onClose}
        title={<span className="text-[19px] leading-tight">{student?.name ?? 'Student'}</span>}
        subtitle={
          student ? (
            <span className="text-[12px] text-ink-soft">
              Class: {className || '—'}
              <span className="text-muted"> · </span>
              Batch: {batchName || '—'}
            </span>
          ) : undefined
        }
      >
        {!student ? (
          <div className="space-y-2">
            <div className="h-5 w-2/3 animate-pulse rounded bg-neutral-100" />
            <div className="h-24 animate-pulse rounded-lg bg-neutral-100" />
          </div>
        ) : (
          <div className="space-y-4">
            <section className="rounded-2xl border border-line bg-surface p-3">
              <div className="flex items-stretch gap-3">
                <div className="min-w-0 flex-1">
                  <p className="text-[10.5px] font-medium uppercase tracking-[0.08em] text-muted">
                    Total overdue
                  </p>
                  {allClear ? (
                    <p className="mt-1 text-[19px] font-semibold leading-tight text-brand">
                      All clear
                    </p>
                  ) : (
                    <p className="num mt-1 text-[19px] font-semibold leading-tight text-danger">
                      {formatMoney(totalOutstanding)}{' '}
                      <span className="text-[12px] font-medium">unpaid</span>
                    </p>
                  )}
                </div>

                <div className="w-px shrink-0 bg-line" aria-hidden />

                <div className="flex shrink-0 items-center">
                  <button
                    type="button"
                    onClick={scrollToReminder}
                    disabled={allClear}
                    className={clsx(
                      'tap inline-flex h-full min-h-11 items-center gap-1.5 rounded-xl border px-3 text-[12.5px] font-semibold transition-colors',
                      allClear
                        ? 'cursor-not-allowed border-line bg-neutral-50 text-muted opacity-60'
                        : 'border-brand bg-brand text-[#04231b] hover:bg-brand-dark',
                    )}
                  >
                    <BellRing className="size-4" aria-hidden />
                    Send reminder
                  </button>
                </div>
              </div>
            </section>

            <section>
              <div className="mb-2 flex items-center justify-between gap-2">
                <h3 className="flex items-center gap-1 text-[12px] font-semibold uppercase tracking-wide text-muted">
                  Fee history
                  <ArrowDown className="size-3.5" aria-hidden />
                </h3>
                <span className="text-[10.5px] text-muted">
                  {formatDate(student.joinDate)} → {monthLabel(thisMonth)}
                </span>
              </div>

              <ul className="edge h-[268px] overflow-y-auto overscroll-contain rounded-xl border bg-surface/40">
                {history.length === 0 ? (
                  <li className="px-3 py-4 text-center text-[12.5px] text-muted">
                    No fee records yet. They appear from the month this student joined.
                  </li>
                ) : (
                  history.map((entry) => (
                    <li key={entry.month} className="border-b border-line px-3 py-2.5 last:border-b-0">
                      <div className="flex items-center gap-2">
                        <div className="min-w-0 flex-1">
                          <p className="text-[12.5px] font-semibold text-ink">
                            {monthLabel(entry.month)}
                          </p>
                          <p className="num mt-0.5 text-[10.5px] text-muted">
                            {formatMoney(entry.paid)} / {formatMoney(entry.due)}
                            {entry.balance > 0 ? (
                              <span className="text-danger"> · {formatMoney(entry.balance)} due</span>
                            ) : null}
                          </p>
                        </div>

                        <PaymentStatusBadge status={entry.status === 'none' ? 'unpaid' : entry.status} />
                      </div>

                      {/* Every month can be switched either way, not only undone. */}
                      <div className="mt-2 flex items-center gap-1.5">
                        {entry.balance > 0 ? (
                          <button
                            type="button"
                            onClick={() => void markMonthPaid(entry)}
                            disabled={busyMonth === entry.month}
                            className="tap flex flex-1 items-center justify-center gap-1 rounded-lg border border-success/25 bg-success-soft px-2 py-1.5 text-[11px] font-semibold text-success transition-colors hover:border-success/50 disabled:opacity-50"
                            title={`Mark ${monthLabel(entry.month)} paid`}
                          >
                            <Check className="size-3" strokeWidth={3} aria-hidden />
                            Mark paid
                          </button>
                        ) : null}
                        {entry.paid > 0 ? (
                          <button
                            type="button"
                            onClick={() => void unmark(entry)}
                            disabled={busyMonth === entry.month}
                            className="tap flex flex-1 items-center justify-center gap-1 rounded-lg border border-line bg-surface-2 px-2 py-1.5 text-[11px] font-medium text-ink-soft transition-colors hover:border-danger/50 hover:bg-danger-soft hover:text-danger disabled:opacity-50"
                            title={`Mark ${monthLabel(entry.month)} unpaid`}
                          >
                            <X className="size-3" strokeWidth={3} aria-hidden />
                            Mark unpaid
                          </button>
                        ) : null}
                      </div>
                    </li>
                  ))
                )}
              </ul>
            </section>

            <section>
              <h3 className="mb-2 text-[12px] font-semibold uppercase tracking-wide text-muted">
                Student information
              </h3>
              <dl className="edge divide-y divide-line rounded-xl border bg-surface/40 text-[12.5px]">
                <div className="flex items-center justify-between px-3 py-2">
                  <dt className="text-muted">Class</dt>
                  <dd className="text-ink-soft">{className || '—'}</dd>
                </div>
                <div className="flex items-center justify-between px-3 py-2">
                  <dt className="text-muted">Batch</dt>
                  <dd className="text-ink-soft">{batchName || '—'}</dd>
                </div>
                <div className="flex items-center justify-between px-3 py-2">
                  <dt className="text-muted">Guardian</dt>
                  <dd className="text-ink-soft">{student.guardianName || '—'}</dd>
                </div>
                <div className="flex items-center justify-between px-3 py-2">
                  <dt className="text-muted">Phone</dt>
                  <dd>
                    {student.guardianPhone ? (
                      <a
                        href={`tel:${student.guardianPhone}`}
                        className="inline-flex items-center gap-1 text-accent hover:underline"
                      >
                        <Phone className="size-3" aria-hidden />
                        {student.guardianPhone}
                      </a>
                    ) : (
                      <span className="text-muted">—</span>
                    )}
                  </dd>
                </div>
                <div className="flex items-center justify-between px-3 py-2">
                  <dt className="text-muted">Monthly fee</dt>
                  <dd className="num text-ink">{formatMoney(student.monthlyFee)}</dd>
                </div>
                <div className="flex items-center justify-between px-3 py-2">
                  <dt className="text-muted">Joined</dt>
                  <dd className="text-ink-soft">{formatDate(student.joinDate)}</dd>
                </div>
                <div className="flex items-center justify-between px-3 py-2">
                  <dt className="text-muted">Status</dt>
                  <dd>
                    <Badge tone={student.status === 'active' ? 'green' : 'neutral'}>
                      {student.status === 'active' ? 'Active' : 'Inactive'}
                    </Badge>
                  </dd>
                </div>
                {student.note ? (
                  <div className="px-3 py-2">
                    <dt className="text-muted">Notes</dt>
                    <dd className="mt-0.5 leading-relaxed text-ink-soft">{student.note}</dd>
                  </div>
                ) : null}
              </dl>
            </section>

            <section>
              <h3 className="mb-2 text-[12px] font-semibold uppercase tracking-wide text-muted">
                Exam history
              </h3>
              {examHistory === undefined ? (
                <div className="h-16 animate-pulse rounded-xl bg-neutral-100" />
              ) : examHistory.length === 0 ? (
                <p className="rounded-xl border border-line bg-surface/40 px-3 py-3 text-[12px] leading-relaxed text-muted">
                  No exam results yet. Exams appear here after this student is added to an exam.
                </p>
              ) : (
                <ul className="space-y-2">
                  {examHistory.map((entry) => (
                    <li key={entry.examId} className="rounded-xl border border-line bg-surface/40 p-3">
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <p className="text-[12.5px] font-semibold leading-snug text-ink">
                            {entry.examName}
                          </p>
                          <p className="mt-0.5 text-[10.5px] text-muted">
                            {formatDate(entry.date)}
                            {entry.folderName ? ` · ${entry.folderName}` : ''}
                            {entry.semester ? ` · ${entry.semester}` : ''}
                          </p>
                        </div>
                        <Badge
                          tone={
                            entry.outcome === 'pass'
                              ? 'green'
                              : entry.outcome === 'fail'
                                ? 'red'
                                : 'amber'
                          }
                          className="shrink-0"
                        >
                          {entry.outcome === 'pass'
                            ? 'Pass'
                            : entry.outcome === 'fail'
                              ? 'Fail'
                              : 'Incomplete'}
                        </Badge>
                      </div>

                      <dl className="mt-2 divide-y divide-line rounded-lg border border-line bg-surface/60 text-[11.5px]">
                        {entry.subjects.map((subject) => (
                          <div
                            key={subject.subjectId}
                            className="flex items-center justify-between gap-2 px-2.5 py-1.5"
                          >
                            <dt className="min-w-0 truncate text-muted">{subject.name}</dt>
                            <dd
                              className={clsx(
                                'num shrink-0 font-medium',
                                subject.status === 'entered'
                                  ? 'text-ink'
                                  : subject.status === 'absent'
                                    ? 'text-warn'
                                    : 'text-muted',
                              )}
                            >
                              {subject.status === 'entered' && subject.marks !== null
                                ? `${subject.marks} / ${subject.maxMarks}`
                                : subject.status === 'absent'
                                  ? 'Absent'
                                  : 'Not entered'}
                            </dd>
                          </div>
                        ))}
                      </dl>

                      <div className="mt-2 flex flex-wrap items-center justify-between gap-x-3 gap-y-1 text-[11px] text-muted">
                        <span>
                          Total{' '}
                          <span className="num font-semibold text-ink-soft">
                            {entry.totalMarks} / {entry.maxTotal}
                          </span>
                        </span>
                        <span>
                          Percentage{' '}
                          <span className="num font-semibold text-ink-soft">
                            {entry.percentage !== null ? `${entry.percentage}%` : 'Incomplete'}
                          </span>
                        </span>
                      </div>
                      <p className="mt-1 text-[10.5px] text-muted">
                        {entry.change !== null ? (
                          <>
                            Previous performance:{' '}
                            <span
                              className={clsx(
                                'num font-semibold',
                                entry.change >= 0 ? 'text-success' : 'text-danger',
                              )}
                            >
                              {entry.change >= 0 ? '+' : ''}
                              {entry.change}%
                            </span>{' '}
                            from {entry.previousPercentage}%
                          </>
                        ) : entry.percentage !== null ? (
                          <>Previous performance: first complete result</>
                        ) : (
                          <>Previous performance: no complete result yet</>
                        )}
                      </p>
                    </li>
                  ))}
                </ul>
              )}
            </section>

            <section ref={reminderRef} className="scroll-mt-2">
              <ReminderPanel
                student={student}
                className={className}
                month={month}
                outstanding={totalOutstanding}
                language={language}
                onLanguageChange={setLanguage}
                message={message}
                onMessageChange={setMessage}
                onSetNumber={() => onEdit(student)}
              />
            </section>

            <div className="space-y-2 pt-1">
              <div className="grid grid-cols-2 gap-2">
                <Button variant="primary" onClick={() => onRecordPayment(student.id)}>
                  <Wallet className="size-3.5" aria-hidden />
                  Record payment
                </Button>
                <Button onClick={() => onEdit(student)}>
                  <Pencil className="size-3.5" aria-hidden />
                  Edit details
                </Button>
              </div>
              <Button
                variant="danger-ghost"
                className="w-full justify-center"
                onClick={() => setConfirmDelete(true)}
              >
                <Trash2 className="size-3.5" aria-hidden />
                Delete student
              </Button>
            </div>
          </div>
        )}
      </Drawer>

      <ConfirmDialog
        open={confirmDelete}
        onClose={() => setConfirmDelete(false)}
        onConfirm={handleDelete}
        title="Delete this student?"
        danger
        confirmLabel="Delete permanently"
        body={
          <>
            <strong>{student?.name}</strong> and all their fee records and payments will be removed
            from this browser. This cannot be undone — export a backup first if you might need the
            history.
          </>
        }
      />
    </>
  );
}
