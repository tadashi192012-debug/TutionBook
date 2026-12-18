/**
 * Records for the Exam & Marks Management System.
 *
 * These live in the same local IndexedDB database as the rest of TuitionBook.
 * Exam records keep snapshots (student names, subject names, max/pass marks)
 * so changing a student or the subject library never rewrites history.
 */

export type ExamMarkStatus = 'entered' | 'absent';

export interface ExamFolder {
  id: string;
  name: string;
  /** The four built-in folders can never be renamed or deleted. */
  isDefault: boolean;
  /** Default folders use 0..3; custom folders sort by createdAt. */
  order: number;
  createdAt: number;
  updatedAt: number;
}

export const DEFAULT_EXAM_FOLDERS: { id: string; name: string; order: number }[] = [
  { id: 'fx_default_daily', name: 'Daily Exams', order: 0 },
  { id: 'fx_default_monthly', name: 'Monthly Exams', order: 1 },
  { id: 'fx_default_weekly', name: 'Weekly Exams', order: 2 },
  { id: 'fx_default_final', name: 'Final Exams', order: 3 },
];

export interface Subject {
  id: string;
  name: string;
  createdAt: number;
  updatedAt: number;
}

/** A subject as configured for one exam — a snapshot of the library entry. */
export interface ExamSubjectConfig {
  subjectId: string;
  name: string;
  maxMarks: number;
  passMarks: number | null;
}

/** A student enrolled in one exam — a snapshot of the student record. */
export interface ExamStudentSnapshot {
  studentId: string;
  name: string;
  code: string;
  guardianName: string;
  guardianPhone: string;
}

export interface ExamRecord {
  id: string;
  folderId: string;
  name: string;
  /** YYYY-MM-DD */
  date: string;
  classId: string | null;
  batchId: string | null;
  className: string;
  batchName: string;
  semester: string;
  students: ExamStudentSnapshot[];
  subjects: ExamSubjectConfig[];
  createdAt: number;
  updatedAt: number;
}

/**
 * One mark for one student in one subject of one exam.
 * `id` is derived from the three ids, so a mark can never be filed under the
 * wrong subject. A blank mark has no record at all — it is never stored as 0.
 */
export interface ExamMark {
  id: string;
  examId: string;
  studentId: string;
  subjectId: string;
  status: ExamMarkStatus;
  /** A number when status is 'entered'; null when absent. */
  marks: number | null;
  updatedAt: number;
}

export interface ExamMeta {
  id: 'examMeta';
  schemaVersion: number;
  updatedAt: number;
}

export const EXAM_META_ID = 'examMeta';
export const EXAM_SCHEMA_VERSION = 1;

/** The one key every marks record is stored under. */
export function examMarkId(examId: string, studentId: string, subjectId: string): string {
  return `${examId}__${studentId}__${subjectId}`;
}

/* ------------------------------- drafts ------------------------------- */

export interface ExamDraftCell {
  raw: string;
  absent: boolean;
}

/** Unsaved marks kept in localStorage so a refresh never loses typing. */
export interface ExamDraft {
  savedAt: number;
  cells: Record<string, ExamDraftCell>;
}
