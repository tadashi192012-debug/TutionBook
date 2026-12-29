/**
 * Read side — turns the stored tables into the flat rows the screens show.
 *
 * One student becomes one row: their class and batch names, this month's due
 * and paid amounts, the resulting status, and their lifetime balance.
 * Pure functions: no database access, easy to reason about.
 */

import { buildFeeRow, outstandingBalance } from './fees';
import { invoiceId } from './ids';
import type {
  Batch,
  Invoice,
  Payment,
  PaymentStatus,
  Student,
  TuitionClass,
} from './types';

export interface StudentRow {
  student: Student;
  className: string;
  batchName: string;
  invoice: Invoice | null;
  due: number;
  paid: number;
  balance: number;
  status: PaymentStatus;
  /** Money still owed from months before the selected one. */
  previousDue: number;
  /** How many months up to the selected one still have a due. */
  unpaidMonths: number;
  lifetimeBalance: number;
  monthPayments: Payment[];
}

export interface BuildRowsInput {
  students: Student[];
  classes: TuitionClass[];
  batches: Batch[];
  invoices: Invoice[];
  payments: Payment[];
  month: string;
  overdueAfterDay: number;
}

export function buildStudentRows({
  students,
  classes,
  batches,
  invoices,
  payments,
  month,
  overdueAfterDay,
}: BuildRowsInput): StudentRow[] {
  const classNames = new Map(classes.map((row) => [row.id, row.name]));
  const batchNames = new Map(batches.map((row) => [row.id, row.name]));

  const invoicesByStudent = new Map<string, Invoice[]>();
  for (const invoice of invoices) {
    const list = invoicesByStudent.get(invoice.studentId);
    if (list) list.push(invoice);
    else invoicesByStudent.set(invoice.studentId, [invoice]);
  }

  const paymentsByInvoice = new Map<string, Payment[]>();
  const paidByInvoice = new Map<string, number>();
  for (const payment of payments) {
    const list = paymentsByInvoice.get(payment.invoiceId);
    if (list) list.push(payment);
    else paymentsByInvoice.set(payment.invoiceId, [payment]);
    paidByInvoice.set(payment.invoiceId, (paidByInvoice.get(payment.invoiceId) ?? 0) + payment.amount);
  }

  return students.map((student) => {
    const studentInvoices = invoicesByStudent.get(student.id) ?? [];
    // Before the monthly record is generated, show the student's current fee so
    // a fresh month never looks paid. Months before joining owe nothing.
    const owesForMonth = student.status === 'active' && month >= student.joinDate.slice(0, 7);
    const storedInvoice = studentInvoices.find((row) => row.month === month) ?? null;
    const invoice =
      storedInvoice ??
      ({
        id: invoiceId(student.id, month),
        studentId: student.id,
        month,
        amountDue: owesForMonth ? student.monthlyFee : 0,
        createdAt: 0,
        note: '',
      } as Invoice);
    const monthPayments = paymentsByInvoice.get(invoice.id) ?? [];
    const fee = buildFeeRow(student, invoice, monthPayments, overdueAfterDay);
    // Old dues come from the stored records before the selected month, so a
    // payment this month never hides what is still owed from earlier ones.
    const previousDue =
      Math.round(
        studentInvoices.reduce((sum, row) => {
          if (row.month >= month) return sum;
          const paid = paidByInvoice.get(row.id) ?? 0;
          return sum + Math.max(0, row.amountDue - paid);
        }, 0) * 100,
      ) / 100;

    // Old months still owed before the selected one, plus this month when it
    // is not fully paid. This drives the "2 months unpaid" line on a row.
    let unpaidMonths = 0;
    for (const row of studentInvoices) {
      if (row.month >= month) continue;
      const paid = paidByInvoice.get(row.id) ?? 0;
      if (row.amountDue - paid > 0.5) unpaidMonths += 1;
    }
    if (fee.balance > 0.5) unpaidMonths += 1;

    return {
      student,
      className: student.classId ? classNames.get(student.classId) ?? '—' : '—',
      batchName: student.batchId ? batchNames.get(student.batchId) ?? '—' : '—',
      invoice: storedInvoice,
      due: fee.due,
      paid: fee.paid,
      balance: fee.balance,
      status: fee.status,
      previousDue,
      unpaidMonths,
      lifetimeBalance: outstandingBalance(studentInvoices, payments),
      monthPayments,
    };
  });
}

export function batchOptions(batches: Batch[], classes: TuitionClass[]) {
  const classNames = new Map(classes.map((row) => [row.id, row.name]));
  return batches.map((batch) => ({
    value: batch.id,
    label: `${classNames.get(batch.classId) ?? 'Class'} · ${batch.name}`,
  }));
}

export function studentSearchText(row: StudentRow): string {
  return [
    row.student.name,
    row.student.code,
    row.student.guardianName,
    row.student.guardianPhone,
    row.className,
    row.batchName,
  ]
    .join(' ')
    .toLowerCase();
}
