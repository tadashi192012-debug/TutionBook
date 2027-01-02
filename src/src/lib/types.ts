/**
 * The records the app stores. Nothing else.
 *
 * A tutor has: classes, batches, students, one fee record per student per
 * month, the payments made against those fee records, and app settings.
 * Every record carries a stable string id so rows can be referenced across
 * tables.
 */

export type PaymentMethod = 'cash' | 'bkash' | 'nagad' | 'bank';
export type StudentStatus = 'active' | 'inactive';
export type PaymentStatus = 'paid' | 'partial' | 'unpaid' | 'overdue';

export interface TuitionClass {
  id: string;
  name: string;
  createdAt: number;
}

export interface Batch {
  id: string;
  classId: string;
  name: string;
  /** Free text, e.g. "Sat–Mon, 5:00 PM" */
  schedule: string;
  createdAt: number;
}

export interface Student {
  id: string;
  /** Human friendly roll number, e.g. STU-0007 */
  code: string;
  name: string;
  guardianName: string;
  guardianPhone: string;
  classId: string | null;
  batchId: string | null;
  monthlyFee: number;
  /** YYYY-MM-DD (Asia/Dhaka) */
  joinDate: string;
  status: StudentStatus;
  note: string;
  createdAt: number;
  updatedAt: number;
}

/**
 * A monthly fee record ("invoice") for one student.
 * `amountDue` is a snapshot of the monthly fee at generation time, so changing
 * a student's fee later never rewrites history.
 */
export interface Invoice {
  id: string;
  studentId: string;
  /** YYYY-MM */
  month: string;
  amountDue: number;
  createdAt: number;
  note: string;
}

export interface Payment {
  id: string;
  studentId: string;
  invoiceId: string;
  /** YYYY-MM, duplicated for cheap month queries */
  month: string;
  amount: number;
  method: PaymentMethod;
  /** YYYY-MM-DD (Asia/Dhaka) */
  paidAt: string;
  note: string;
  receiptNo: string;
  createdAt: number;
}

export interface AppSettings {
  id: 'app';
  tutorName: string;
  instituteName: string;
  phone: string;
  /** Optional second contact number, kept with the tuition profile. */
  altPhone?: string;
  /** Day of month after which an unpaid fee becomes Overdue */
  overdueAfterDay: number;
  defaultFee: number;
  paymentInstructions: string;
  reminderLanguage: 'en' | 'bn';
  lastMonth: string;
  updatedAt: number;
}

export const PAYMENT_METHODS: { value: PaymentMethod; label: string }[] = [
  { value: 'cash', label: 'Cash' },
  { value: 'bkash', label: 'bKash' },
  { value: 'nagad', label: 'Nagad' },
  { value: 'bank', label: 'Bank transfer' },
];
