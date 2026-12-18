import Dexie, { type Table } from 'dexie';
import type { AppSettings, Batch, Invoice, Payment, Student, TuitionClass } from './types';
import type { ExamFolder, ExamMark, ExamMeta, ExamRecord, Subject } from './examTypes';

/**
 * Local storage — IndexedDB through Dexie, in this browser only.
 *
 * Six tables: classes, batches, students, invoices, payments, settings.
 * The unique [studentId+month] index on invoices is what guarantees "one fee
 * record per student per month"; generating a month can never duplicate it.
 */
export class TuitionDatabase extends Dexie {
  classes!: Table<TuitionClass, string>;
  batches!: Table<Batch, string>;
  students!: Table<Student, string>;
  invoices!: Table<Invoice, string>;
  payments!: Table<Payment, string>;
  settings!: Table<AppSettings, string>;
  examFolders!: Table<ExamFolder, string>;
  exams!: Table<ExamRecord, string>;
  subjects!: Table<Subject, string>;
  examMarks!: Table<ExamMark, string>;
  examMeta!: Table<ExamMeta, string>;

  constructor() {
    super('hishab_tuition_manager');

    // Version 3 is the plain schema: the unused attendance table from older
    // installs is dropped, every other table is untouched.
    this.version(3).stores({
      classes: 'id, name',
      batches: 'id, classId, name',
      students: 'id, code, name, classId, batchId, status, joinDate',
      invoices: 'id, studentId, month, &[studentId+month]',
      payments: 'id, studentId, invoiceId, month, paidAt, method',
      settings: 'id',
    });

    // Version 4 adds the exam tables only. Every existing table keeps its
    // data and indexes untouched.
    this.version(4).stores({
      classes: 'id, name',
      batches: 'id, classId, name',
      students: 'id, code, name, classId, batchId, status, joinDate',
      invoices: 'id, studentId, month, &[studentId+month]',
      payments: 'id, studentId, invoiceId, month, paidAt, method',
      settings: 'id',
      examFolders: 'id, name, isDefault',
      exams: 'id, folderId, date, classId, batchId',
      subjects: 'id, name',
      examMarks: 'id, examId, studentId, subjectId, [examId+subjectId]',
      examMeta: 'id',
    });
  }
}

export const db = new TuitionDatabase();

/* ------------------------------------------------------------------ *
 * Save signal — lets the UI show a "Saved" indicator without polling.
 * ------------------------------------------------------------------ */

type SaveListener = (at: number) => void;
const saveListeners = new Set<SaveListener>();

export function onSaved(listener: SaveListener): () => void {
  saveListeners.add(listener);
  return () => saveListeners.delete(listener);
}

export function markSaved(): void {
  const at = Date.now();
  for (const listener of saveListeners) listener(at);
}

/** Thrown when the browser refuses to write (quota, private mode, blocked). */
export class StorageError extends Error {
  constructor(message: string, readonly cause?: unknown) {
    super(message);
    this.name = 'StorageError';
  }
}

/**
 * Wraps a write so storage failures surface as a readable error instead of a
 * silent failure. Never swallows: rethrows as StorageError.
 */
export async function safeWrite<T>(work: () => Promise<T>): Promise<T> {
  try {
    const result = await work();
    markSaved();
    return result;
  } catch (error) {
    if (error instanceof StorageError) throw error;
    const name = (error as { name?: string } | null)?.name;
    if (name === 'QuotaExceededError') {
      throw new StorageError(
        'This browser has no storage space left. Export a backup and remove old records.',
        error,
      );
    }
    if (name === 'InvalidStateError' || name === 'SecurityError') {
      throw new StorageError(
        'This browser blocked local storage (private mode or site data disabled). Your changes were not saved.',
        error,
      );
    }
    throw new StorageError(
      error instanceof Error ? error.message : 'Could not save to this browser.',
      error,
    );
  }
}

/* ------------------------------ settings ---------------------------- */

const DEFAULT_SETTINGS: AppSettings = {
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
};

export async function loadSettings(): Promise<AppSettings> {
  const existing = await db.settings.get('app');
  if (existing) return { ...DEFAULT_SETTINGS, ...existing };
  const fresh: AppSettings = { ...DEFAULT_SETTINGS, updatedAt: Date.now() };
  await db.settings.put(fresh);
  return fresh;
}
