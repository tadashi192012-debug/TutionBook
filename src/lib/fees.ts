/**
 * Fee rules — pure arithmetic, no storage, no React.
 *
 * One month of one student:
 *   due     = the amount recorded for that month
 *   paid    = the payments recorded against that month
 *   balance = due - paid (never below zero)
 */

import { currentMonth, dayOfMonth, monthRange, todayISO } from './date';
import type { Invoice, Payment, PaymentStatus, Student } from './types';

export interface FeeRow {
  student: Student;
  invoice: Invoice | null;
  due: number;
  paid: number;
  balance: number;
  status: PaymentStatus;
  payments: Payment[];
}

export interface FeeTotals {
  expected: number;
  collected: number;
  outstanding: number;
  paidCount: number;
  partialCount: number;
  unpaidCount: number;
  overdueCount: number;
}

export function sumPayments(payments: Payment[]): number {
  return payments.reduce((total, payment) => total + payment.amount, 0);
}

/**
 * Status rules:
 * - paid:    balance <= 0
 * - partial: some money received but a balance remains
 * - unpaid:  nothing received, and the month is not past its due day
 * - overdue: nothing (or too little) received and the month is past its due day
 */
export function resolveStatus(
  balance: number,
  paid: number,
  month: string,
  overdueAfterDay: number,
  today = todayISO(),
): PaymentStatus {
  if (balance <= 0) return 'paid';
  const thisMonth = currentMonth();
  const isPastDue =
    month < thisMonth || (month === thisMonth && dayOfMonth(today) > overdueAfterDay);
  if (paid > 0) return isPastDue ? 'overdue' : 'partial';
  return isPastDue ? 'overdue' : 'unpaid';
}

export function buildFeeRow(
  student: Student,
  invoice: Invoice | null,
  monthPayments: Payment[],
  overdueAfterDay: number,
  today = todayISO(),
): FeeRow {
  const due = invoice?.amountDue ?? 0;
  const paid = sumPayments(monthPayments);
  const balance = Math.max(0, Math.round((due - paid) * 100) / 100);
  return {
    student,
    invoice,
    due,
    paid,
    balance,
    status: resolveStatus(balance, paid, invoice?.month ?? currentMonth(), overdueAfterDay, today),
    payments: monthPayments,
  };
}

export interface FeeTotalsInput {
  due: number;
  paid: number;
  balance: number;
  status: PaymentStatus;
}

export function totals(rows: FeeTotalsInput[]): FeeTotals {
  const result: FeeTotals = {
    expected: 0,
    collected: 0,
    outstanding: 0,
    paidCount: 0,
    partialCount: 0,
    unpaidCount: 0,
    overdueCount: 0,
  };
  for (const row of rows) {
    result.expected += row.due;
    result.collected += Math.min(row.paid, row.due);
    result.outstanding += row.balance;
    if (row.status === 'paid') result.paidCount += 1;
    if (row.status === 'partial') result.partialCount += 1;
    if (row.status === 'unpaid') result.unpaidCount += 1;
    if (row.status === 'overdue') result.overdueCount += 1;
  }
  result.expected = Math.round(result.expected * 100) / 100;
  result.collected = Math.round(result.collected * 100) / 100;
  result.outstanding = Math.round(result.outstanding * 100) / 100;
  return result;
}

/**
 * Lifetime outstanding balance across every generated fee record.
 * Overpayments are clamped per month so a prepayment in one month cannot
 * silence a real debt in another.
 */
export function outstandingBalance(invoiceList: Invoice[], paymentList: Payment[]): number {
  const paidByInvoice = new Map<string, number>();
  for (const payment of paymentList) {
    paidByInvoice.set(payment.invoiceId, (paidByInvoice.get(payment.invoiceId) ?? 0) + payment.amount);
  }
  let total = 0;
  for (const invoice of invoiceList) {
    const paid = paidByInvoice.get(invoice.id) ?? 0;
    total += Math.max(0, invoice.amountDue - paid);
  }
  return Math.round(total * 100) / 100;
}

/** How the month's money arrived — cash, bKash, Nagad, bank. */
export function methodTotals(paymentList: Payment[]): Record<string, number> {
  const result: Record<string, number> = {};
  for (const payment of paymentList) {
    result[payment.method] = (result[payment.method] ?? 0) + payment.amount;
  }
  return result;
}

/** Payments received on time, used by reports over a month window. */
export function paymentsInMonth(paymentList: Payment[], month: string): Payment[] {
  const { start, end } = monthRange(month);
  return paymentList.filter((payment) => payment.paidAt >= start && payment.paidAt <= end);
}
