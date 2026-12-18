/** Backup / restore of the whole local database as JSON. */

import { db, safeWrite } from './db';
import { todayISO } from './date';
import type {
  AppSettings,
  Batch,
  Invoice,
  Payment,
  Student,
  TuitionClass,
} from './types';
import type { ExamFolder, ExamMark, ExamMeta, ExamRecord, Subject } from './examTypes';

export interface BackupFile {
  app: 'hishab-tuition-manager';
  version: number;
  exportedAt: string;
  counts: Record<string, number>;
  data: {
    classes: TuitionClass[];
    batches: Batch[];
    students: Student[];
    invoices: Invoice[];
    payments: Payment[];
    settings: AppSettings[];
    // Added with the exam system. Older backups do not have these lists.
    examFolders?: ExamFolder[];
    exams?: ExamRecord[];
    subjects?: Subject[];
    examMarks?: ExamMark[];
    examMeta?: ExamMeta[];
  };
}

export const BACKUP_VERSION = 1;

export async function createBackup(): Promise<BackupFile> {
  const [
    classes,
    batches,
    students,
    invoices,
    payments,
    settings,
    examFolders,
    exams,
    subjects,
    examMarks,
    examMeta,
  ] = await Promise.all([
    db.classes.toArray(),
    db.batches.toArray(),
    db.students.toArray(),
    db.invoices.toArray(),
    db.payments.toArray(),
    db.settings.toArray(),
    db.examFolders.toArray(),
    db.exams.toArray(),
    db.subjects.toArray(),
    db.examMarks.toArray(),
    db.examMeta.toArray(),
  ]);
  return {
    app: 'hishab-tuition-manager',
    version: BACKUP_VERSION,
    exportedAt: new Date().toISOString(),
    counts: {
      classes: classes.length,
      batches: batches.length,
      students: students.length,
      invoices: invoices.length,
      payments: payments.length,
      examFolders: examFolders.length,
      exams: exams.length,
      subjects: subjects.length,
      examMarks: examMarks.length,
    },
    data: {
      classes,
      batches,
      students,
      invoices,
      payments,
      settings,
      examFolders,
      exams,
      subjects,
      examMarks,
      examMeta,
    },
  };
}

function assertArray(value: unknown, label: string): unknown[] {
  if (!Array.isArray(value)) throw new Error(`Backup is missing a valid "${label}" list.`);
  return value;
}

/** Validates a parsed backup before touching the database. */
export function validateBackup(raw: unknown): BackupFile {
  if (!raw || typeof raw !== 'object') throw new Error('This file is not a TuitionBook backup.');
  const candidate = raw as Partial<BackupFile>;
  if (candidate.app !== 'hishab-tuition-manager') {
    throw new Error('This JSON file was not exported from TuitionBook.');
  }
  if (!candidate.data || typeof candidate.data !== 'object') {
    throw new Error('Backup file has no data section.');
  }
  const data = candidate.data as Record<string, unknown>;
  assertArray(data.students, 'students');
  assertArray(data.classes, 'classes');
  assertArray(data.batches, 'batches');
  assertArray(data.invoices, 'invoices');
  assertArray(data.payments, 'payments');
  return candidate as BackupFile;
}

/**
 * Replace-all restore. Runs in one transaction so a failure leaves the
 * existing data untouched. Backups made by older versions may carry an extra
 * attendance list; it is simply ignored. Exam lists are optional so old
 * backups still restore and leave current exam data alone.
 */
export async function restoreBackup(backup: BackupFile): Promise<void> {
  const data = backup.data;
  const hasExams = Array.isArray(data.exams) || Array.isArray(data.examFolders);
  const tables = hasExams
    ? [
        db.classes,
        db.batches,
        db.students,
        db.invoices,
        db.payments,
        db.settings,
        db.examFolders,
        db.exams,
        db.subjects,
        db.examMarks,
        db.examMeta,
      ]
    : [db.classes, db.batches, db.students, db.invoices, db.payments, db.settings];
  await safeWrite(() =>
    db.transaction('rw', tables, async () => {
      await Promise.all([
        db.classes.clear(),
        db.batches.clear(),
        db.students.clear(),
        db.invoices.clear(),
        db.payments.clear(),
      ]);
      await db.classes.bulkPut(data.classes ?? []);
      await db.batches.bulkPut(data.batches ?? []);
      await db.students.bulkPut(data.students ?? []);
      await db.invoices.bulkPut(data.invoices ?? []);
      await db.payments.bulkPut(data.payments ?? []);
      if (data.settings?.length) await db.settings.bulkPut(data.settings);
      if (hasExams) {
        await Promise.all([
          db.examFolders.clear(),
          db.exams.clear(),
          db.subjects.clear(),
          db.examMarks.clear(),
          db.examMeta.clear(),
        ]);
        if (data.examFolders?.length) await db.examFolders.bulkPut(data.examFolders);
        if (data.exams?.length) await db.exams.bulkPut(data.exams);
        if (data.subjects?.length) await db.subjects.bulkPut(data.subjects);
        if (data.examMarks?.length) await db.examMarks.bulkPut(data.examMarks);
        if (data.examMeta?.length) await db.examMeta.bulkPut(data.examMeta);
      }
    }),
  );
}

export async function clearAllData(keepSettings = true): Promise<void> {
  await safeWrite(() =>
    db.transaction(
      'rw',
      [
        db.classes,
        db.batches,
        db.students,
        db.invoices,
        db.payments,
        db.settings,
        db.examFolders,
        db.exams,
        db.subjects,
        db.examMarks,
        db.examMeta,
      ],
      async () => {
        await Promise.all([
          db.classes.clear(),
          db.batches.clear(),
          db.students.clear(),
          db.invoices.clear(),
          db.payments.clear(),
          db.examFolders.clear(),
          db.exams.clear(),
          db.subjects.clear(),
          db.examMarks.clear(),
          db.examMeta.clear(),
        ]);
        if (!keepSettings) await db.settings.clear();
      },
    ),
  );
}

export function backupFilename(): string {
  return `hishab-backup-${todayISO()}.json`;
}
