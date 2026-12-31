/**
 * Save, update, delete and read operations for the Exam Marks Management System.
 *
 * Every exam write goes through safeWrite() and a Dexie transaction on the
 * same local database the rest of TuitionBook uses. Student, fee and payment
 * tables are never written here. The storage layer is kept separate from the
 * screens so an optional cloud sync can be added later behind these calls.
 */

import { db, safeWrite } from './db';
import { isValidISODate } from './date';
import {
  DEFAULT_EXAM_FOLDERS,
  EXAM_META_ID,
  EXAM_SCHEMA_VERSION,
  examMarkId,
  type ExamDraft,
  type ExamFolder,
  type ExamMark,
  type ExamMeta,
  type ExamRecord,
  type ExamStudentSnapshot,
  type ExamSubjectConfig,
  type Subject,
} from './examTypes';

function uid(prefix: string): string {
  const random =
    typeof crypto !== 'undefined' && 'randomUUID' in crypto
      ? crypto.randomUUID()
      : `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
  return `${prefix}_${random}`;
}

/* --------------------------- safe read helpers ------------------------ */

function isObject(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === 'object';
}

function finiteNumber(value: unknown): number | null {
  if (typeof value === 'number' && Number.isFinite(value)) return value;
  if (typeof value === 'string' && value.trim() !== '') {
    const parsed = Number(value);
    if (Number.isFinite(parsed)) return parsed;
  }
  return null;
}

function cleanFolder(raw: unknown): ExamFolder | null {
  if (!isObject(raw)) return null;
  const id = typeof raw.id === 'string' ? raw.id.trim() : '';
  const name = typeof raw.name === 'string' ? raw.name.trim() : '';
  if (!id || !name) return null;
  const createdAt = finiteNumber(raw.createdAt) ?? 0;
  return {
    id,
    name,
    isDefault: raw.isDefault === true,
    order: finiteNumber(raw.order) ?? 99,
    createdAt,
    updatedAt: finiteNumber(raw.updatedAt) ?? createdAt,
  };
}

function cleanSubject(raw: unknown): Subject | null {
  if (!isObject(raw)) return null;
  const id = typeof raw.id === 'string' ? raw.id.trim() : '';
  const name = typeof raw.name === 'string' ? raw.name.trim() : '';
  if (!id || !name) return null;
  const createdAt = finiteNumber(raw.createdAt) ?? 0;
  return { id, name, createdAt, updatedAt: finiteNumber(raw.updatedAt) ?? createdAt };
}

function cleanStudentSnapshot(raw: unknown): ExamStudentSnapshot | null {
  if (!isObject(raw)) return null;
  const studentId = typeof raw.studentId === 'string' ? raw.studentId.trim() : '';
  if (!studentId) return null;
  const name = typeof raw.name === 'string' && raw.name.trim() ? raw.name.trim() : 'Student';
  return {
    studentId,
    name,
    code: typeof raw.code === 'string' ? raw.code : '',
    guardianName: typeof raw.guardianName === 'string' ? raw.guardianName : '',
    guardianPhone: typeof raw.guardianPhone === 'string' ? raw.guardianPhone : '',
  };
}

function cleanSubjectConfig(raw: unknown): ExamSubjectConfig | null {
  if (!isObject(raw)) return null;
  const subjectId = typeof raw.subjectId === 'string' ? raw.subjectId.trim() : '';
  const name = typeof raw.name === 'string' ? raw.name.trim() : '';
  if (!subjectId || !name) return null;
  const max = finiteNumber(raw.maxMarks);
  const maxMarks = max !== null && max > 0 ? Math.round(max * 100) / 100 : 100;
  const pass = raw.passMarks === null || raw.passMarks === undefined ? null : finiteNumber(raw.passMarks);
  const passMarks = pass !== null && pass >= 0 && pass <= maxMarks ? Math.round(pass * 100) / 100 : null;
  return { subjectId, name, maxMarks, passMarks };
}

function cleanExam(raw: unknown): ExamRecord | null {
  if (!isObject(raw)) return null;
  const id = typeof raw.id === 'string' ? raw.id.trim() : '';
  const name = typeof raw.name === 'string' ? raw.name.trim() : '';
  const folderId = typeof raw.folderId === 'string' ? raw.folderId.trim() : '';
  if (!id || !name || !folderId) return null;
  const createdAt = finiteNumber(raw.createdAt) ?? 0;
  const date = typeof raw.date === 'string' && isValidISODate(raw.date) ? raw.date : '';
  const students: ExamStudentSnapshot[] = [];
  const seenStudents = new Set<string>();
  if (Array.isArray(raw.students)) {
    for (const item of raw.students) {
      const student = cleanStudentSnapshot(item);
      if (!student || seenStudents.has(student.studentId)) continue;
      seenStudents.add(student.studentId);
      students.push(student);
    }
  }
  const subjects: ExamSubjectConfig[] = [];
  const seenSubjects = new Set<string>();
  if (Array.isArray(raw.subjects)) {
    for (const item of raw.subjects) {
      const subject = cleanSubjectConfig(item);
      if (!subject || seenSubjects.has(subject.subjectId)) continue;
      seenSubjects.add(subject.subjectId);
      subjects.push(subject);
    }
  }
  return {
    id,
    folderId,
    name,
    date,
    classId: typeof raw.classId === 'string' && raw.classId ? raw.classId : null,
    batchId: typeof raw.batchId === 'string' && raw.batchId ? raw.batchId : null,
    className: typeof raw.className === 'string' ? raw.className : '',
    batchName: typeof raw.batchName === 'string' ? raw.batchName : '',
    semester: typeof raw.semester === 'string' ? raw.semester : '',
    students,
    subjects,
    createdAt,
    updatedAt: finiteNumber(raw.updatedAt) ?? createdAt,
  };
}

function cleanMark(raw: unknown): ExamMark | null {
  if (!isObject(raw)) return null;
  const examId = typeof raw.examId === 'string' ? raw.examId.trim() : '';
  const studentId = typeof raw.studentId === 'string' ? raw.studentId.trim() : '';
  const subjectId = typeof raw.subjectId === 'string' ? raw.subjectId.trim() : '';
  if (!examId || !studentId || !subjectId) return null;
  const updatedAt = finiteNumber(raw.updatedAt) ?? 0;
  if (raw.status === 'absent') {
    return {
      id: examMarkId(examId, studentId, subjectId),
      examId,
      studentId,
      subjectId,
      status: 'absent',
      marks: null,
      updatedAt,
    };
  }
  if (raw.status === 'entered') {
    const marks = finiteNumber(raw.marks);
    if (marks === null || marks < 0) return null;
    return {
      id: examMarkId(examId, studentId, subjectId),
      examId,
      studentId,
      subjectId,
      status: 'entered',
      marks: Math.round(marks * 100) / 100,
      updatedAt,
    };
  }
  return null;
}

/* ---------------------- initialization & migration -------------------- */

async function migrateExamStorage(meta: ExamMeta, now: number): Promise<ExamMeta> {
  let version = Number.isFinite(meta.schemaVersion) ? meta.schemaVersion : 0;
  // Future storage changes run here, one step per version. Version 1 is the
  // first exam schema, so there is nothing to convert yet.
  if (version < 1) version = 1;
  if (version !== meta.schemaVersion) {
    const next: ExamMeta = { id: EXAM_META_ID, schemaVersion: version, updatedAt: now };
    await db.examMeta.put(next);
    return next;
  }
  return meta;
}

/**
 * Creates the four default folders once, repairs their names if needed, and
 * records the storage version. Safe to call on every page load (including a
 * double-mounted first run): it runs in one transaction and re-reads first.
 */
export async function ensureExamDefaults(): Promise<void> {
  await safeWrite(() =>
    db.transaction('rw', [db.examFolders, db.examMeta], async () => {
      const now = Date.now();
      const existing = (await db.examFolders.toArray())
        .map(cleanFolder)
        .filter((row): row is ExamFolder => Boolean(row));

      for (const def of DEFAULT_EXAM_FOLDERS) {
        const byId = existing.find((folder) => folder.id === def.id);
        if (byId) {
          if (byId.name !== def.name || !byId.isDefault || byId.order !== def.order) {
            await db.examFolders.put({
              ...byId,
              name: def.name,
              isDefault: true,
              order: def.order,
              updatedAt: now,
            });
          }
          continue;
        }
        // No duplicate default if a folder with the same name already exists.
        const byName = existing.find(
          (folder) => folder.name.trim().toLowerCase() === def.name.toLowerCase(),
        );
        if (byName) {
          await db.examFolders.put({
            ...byName,
            isDefault: true,
            order: def.order,
            updatedAt: now,
          });
          continue;
        }
        await db.examFolders.add({
          id: def.id,
          name: def.name,
          isDefault: true,
          order: def.order,
          createdAt: now,
          updatedAt: now,
        });
      }

      const rawMeta = await db.examMeta.get(EXAM_META_ID);
      if (!rawMeta) {
        await db.examMeta.put({ id: EXAM_META_ID, schemaVersion: EXAM_SCHEMA_VERSION, updatedAt: now });
      } else {
        const schemaVersion = finiteNumber(rawMeta.schemaVersion) ?? 0;
        await migrateExamStorage({ ...rawMeta, schemaVersion }, now);
      }
    }),
  );
}

/* ------------------------------- folders ------------------------------ */

export async function listFolders(): Promise<ExamFolder[]> {
  const rows = await db.examFolders.toArray();
  return rows
    .map(cleanFolder)
    .filter((row): row is ExamFolder => Boolean(row))
    .sort((a, b) => {
      if (a.isDefault !== b.isDefault) return a.isDefault ? -1 : 1;
      if (a.isDefault && b.isDefault) return a.order - b.order;
      return a.createdAt - b.createdAt || a.name.localeCompare(b.name);
    });
}

export async function createFolder(name: string): Promise<ExamFolder> {
  const trimmed = name.trim();
  if (!trimmed) throw new Error('Folder name is required.');
  if (trimmed.length > 36) throw new Error('Folder name must be 36 characters or fewer.');
  const folder = await safeWrite(() =>
    db.transaction('rw', [db.examFolders], async () => {
      const folders = (await db.examFolders.toArray())
        .map(cleanFolder)
        .filter((row): row is ExamFolder => Boolean(row));
      if (folders.some((row) => row.name.trim().toLowerCase() === trimmed.toLowerCase())) {
        throw new Error(`A folder named "${trimmed}" already exists.`);
      }
      const now = Date.now();
      const record: ExamFolder = {
        id: uid('fld'),
        name: trimmed,
        isDefault: false,
        order: 100,
        createdAt: now,
        updatedAt: now,
      };
      await db.examFolders.add(record);
      return record;
    }),
  );
  return folder;
}

export async function renameFolder(id: string, name: string): Promise<void> {
  const trimmed = name.trim();
  if (!trimmed) throw new Error('Folder name is required.');
  if (trimmed.length > 36) throw new Error('Folder name must be 36 characters or fewer.');
  await safeWrite(() =>
    db.transaction('rw', [db.examFolders], async () => {
      const raw = await db.examFolders.get(id);
      const folder = raw ? cleanFolder(raw) : null;
      if (!folder) throw new Error('Folder not found.');
      if (folder.isDefault) throw new Error('Default folders cannot be renamed.');
      const folders = (await db.examFolders.toArray())
        .map(cleanFolder)
        .filter((row): row is ExamFolder => Boolean(row));
      if (
        folders.some(
          (row) => row.id !== id && row.name.trim().toLowerCase() === trimmed.toLowerCase(),
        )
      ) {
        throw new Error(`A folder named "${trimmed}" already exists.`);
      }
      await db.examFolders.put({ ...folder, name: trimmed, updatedAt: Date.now() });
    }),
  );
}

export type DeleteFolderOptions =
  | { action: 'move'; targetFolderId: string }
  | { action: 'deleteExams' };

/**
 * Deletes a custom folder. Its exams are never removed silently: the caller
 * must choose to move them to another folder or confirm deleting them too.
 */
export async function deleteFolder(id: string, options: DeleteFolderOptions): Promise<number> {
  const removedExamIds = await safeWrite(() =>
    db.transaction('rw', [db.examFolders, db.exams, db.examMarks], async () => {
      const raw = await db.examFolders.get(id);
      const folder = raw ? cleanFolder(raw) : null;
      if (!folder) throw new Error('Folder not found.');
      if (folder.isDefault) throw new Error('Default folders cannot be deleted.');
      const exams = (await db.exams.where('folderId').equals(id).toArray())
        .map(cleanExam)
        .filter((row): row is ExamRecord => Boolean(row));
      const now = Date.now();
      if (options.action === 'move') {
        if (!options.targetFolderId || options.targetFolderId === id) {
          throw new Error('Choose a folder to move the exams to.');
        }
        const rawTarget = await db.examFolders.get(options.targetFolderId);
        const target = rawTarget ? cleanFolder(rawTarget) : null;
        if (!target) throw new Error('The target folder was not found.');
        if (exams.length) {
          await db.exams.bulkPut(
            exams.map((exam) => ({ ...exam, folderId: target.id, updatedAt: now })),
          );
        }
        await db.examFolders.delete(id);
        return [] as string[];
      }
      const ids = exams.map((exam) => exam.id);
      if (ids.length) {
        const marks = await db.examMarks.where('examId').anyOf(ids).toArray();
        await db.examMarks.bulkDelete(marks.map((mark) => mark.id));
        await db.exams.bulkDelete(ids);
      }
      await db.examFolders.delete(id);
      return ids;
    }),
  );
  for (const examId of removedExamIds) clearExamDraft(examId);
  return removedExamIds.length;
}

/* -------------------------------- exams ------------------------------- */

export async function listExams(folderId?: string): Promise<ExamRecord[]> {
  const rows = folderId
    ? await db.exams.where('folderId').equals(folderId).toArray()
    : await db.exams.toArray();
  return rows
    .map(cleanExam)
    .filter((row): row is ExamRecord => Boolean(row))
    .sort(
      (a, b) =>
        b.date.localeCompare(a.date) || b.createdAt - a.createdAt || a.name.localeCompare(b.name),
    );
}

export async function getExam(id: string): Promise<ExamRecord | null> {
  const raw = await db.exams.get(id);
  return raw ? cleanExam(raw) : null;
}

export interface ExamDraftInput {
  name: string;
  date: string;
  folderId: string;
  classId: string | null;
  batchId: string | null;
  className: string;
  batchName: string;
  semester: string;
  students: ExamStudentSnapshot[];
  subjects: ExamSubjectConfig[];
}

interface CleanExamInput {
  name: string;
  date: string;
  folderId: string;
  classId: string | null;
  batchId: string | null;
  className: string;
  batchName: string;
  semester: string;
  students: ExamStudentSnapshot[];
  subjects: ExamSubjectConfig[];
}

function validateExamInput(input: ExamDraftInput): CleanExamInput {
  const name = input.name.trim();
  if (!name) throw new Error('Exam name is required.');
  if (name.length > 80) throw new Error('Exam name must be 80 characters or fewer.');
  if (!input.folderId) throw new Error('Choose an exam folder.');
  if (!isValidISODate(input.date)) throw new Error('Choose a valid exam date.');
  const semester = input.semester.trim();
  if (semester.length > 60) throw new Error('Semester must be 60 characters or fewer.');

  const students: ExamStudentSnapshot[] = [];
  const seenStudents = new Set<string>();
  for (const raw of input.students ?? []) {
    const student = cleanStudentSnapshot(raw);
    if (!student || seenStudents.has(student.studentId)) continue;
    seenStudents.add(student.studentId);
    students.push(student);
  }
  if (!students.length) throw new Error('Select at least one student.');

  const subjects: ExamSubjectConfig[] = [];
  const seenSubjects = new Set<string>();
  for (const raw of input.subjects ?? []) {
    if (!raw || !raw.subjectId) throw new Error('Choose a valid subject.');
    if (seenSubjects.has(raw.subjectId)) throw new Error('Each subject can appear only once.');
    const subject = cleanSubjectConfig(raw);
    if (!subject) throw new Error('Each selected subject needs a name.');
    const max = Number(raw.maxMarks);
    if (!Number.isFinite(max) || max <= 0) {
      throw new Error(`Maximum marks for ${subject.name} must be greater than zero.`);
    }
    const passText = raw.passMarks;
    const pass = passText === null || passText === undefined ? null : Number(passText);
    if (pass !== null && (!Number.isFinite(pass) || pass < 0)) {
      throw new Error(`Pass marks for ${subject.name} must be zero or more.`);
    }
    if (pass !== null && pass > max) {
      throw new Error(`Pass marks for ${subject.name} cannot be more than the maximum marks.`);
    }
    seenSubjects.add(raw.subjectId);
    subjects.push({
      subjectId: subject.subjectId,
      name: subject.name,
      maxMarks: Math.round(max * 100) / 100,
      passMarks: pass === null ? null : Math.round(pass * 100) / 100,
    });
  }
  if (!subjects.length) throw new Error('Select at least one subject.');

  return {
    name,
    date: input.date,
    folderId: input.folderId,
    classId: input.classId || null,
    batchId: input.batchId || null,
    className: input.className.trim(),
    batchName: input.batchName.trim(),
    semester,
    students,
    subjects,
  };
}

export async function createExam(input: ExamDraftInput): Promise<ExamRecord> {
  const clean = validateExamInput(input);
  return safeWrite(() =>
    db.transaction('rw', [db.examFolders, db.exams], async () => {
      const folderRaw = await db.examFolders.get(clean.folderId);
      if (!folderRaw || !cleanFolder(folderRaw)) throw new Error('The exam folder was not found.');
      const now = Date.now();
      const record: ExamRecord = {
        id: uid('exm'),
        ...clean,
        createdAt: now,
        updatedAt: now,
      };
      await db.exams.add(record);
      return record;
    }),
  );
}

export async function updateExam(id: string, input: ExamDraftInput): Promise<ExamRecord> {
  const clean = validateExamInput(input);
  return safeWrite(() =>
    db.transaction('rw', [db.examFolders, db.exams, db.examMarks], async () => {
      const rawExam = await db.exams.get(id);
      const current = rawExam ? cleanExam(rawExam) : null;
      if (!current) throw new Error('Exam not found.');
      const folderRaw = await db.examFolders.get(clean.folderId);
      if (!folderRaw || !cleanFolder(folderRaw)) throw new Error('The exam folder was not found.');

      const subjectMap = new Map(clean.subjects.map((subject) => [subject.subjectId, subject]));
      const studentIds = new Set(clean.students.map((student) => student.studentId));
      const marks = (await db.examMarks.where('examId').equals(id).toArray())
        .map(cleanMark)
        .filter((row): row is ExamMark => Boolean(row));

      const removedMarkIds: string[] = [];
      for (const mark of marks) {
        const subject = subjectMap.get(mark.subjectId);
        if (!subject || !studentIds.has(mark.studentId)) {
          removedMarkIds.push(examMarkId(id, mark.studentId, mark.subjectId));
          continue;
        }
        if (mark.status === 'entered' && mark.marks !== null && mark.marks > subject.maxMarks) {
          throw new Error(
            `Some saved marks for ${subject.name} are above the new maximum of ${subject.maxMarks}. Lower or clear them in Marks entry first.`,
          );
        }
      }
      if (removedMarkIds.length) await db.examMarks.bulkDelete(removedMarkIds);

      const record: ExamRecord = {
        id,
        ...clean,
        createdAt: current.createdAt,
        updatedAt: Date.now(),
      };
      await db.exams.put(record);
      return record;
    }),
  );
}

export async function duplicateExam(id: string): Promise<ExamRecord> {
  return safeWrite(() =>
    db.transaction('rw', [db.examFolders, db.exams], async () => {
      const raw = await db.exams.get(id);
      const current = raw ? cleanExam(raw) : null;
      if (!current) throw new Error('Exam not found.');
      const folderRaw = await db.examFolders.get(current.folderId);
      if (!folderRaw) throw new Error('The exam folder was not found.');
      const now = Date.now();
      const baseName = `${current.name} (copy)`;
      const copy: ExamRecord = {
        ...current,
        id: uid('exm'),
        name: baseName.length > 80 ? baseName.slice(0, 80) : baseName,
        createdAt: now,
        updatedAt: now,
      };
      // Enrollments and subject settings are copied; saved marks are not.
      await db.exams.add(copy);
      return copy;
    }),
  );
}

export async function moveExam(id: string, folderId: string): Promise<void> {
  await safeWrite(() =>
    db.transaction('rw', [db.examFolders, db.exams], async () => {
      const raw = await db.exams.get(id);
      const exam = raw ? cleanExam(raw) : null;
      if (!exam) throw new Error('Exam not found.');
      const folderRaw = await db.examFolders.get(folderId);
      if (!folderRaw || !cleanFolder(folderRaw)) throw new Error('The target folder was not found.');
      if (exam.folderId === folderId) return;
      await db.exams.put({ ...exam, folderId, updatedAt: Date.now() });
    }),
  );
}

export async function deleteExam(id: string): Promise<void> {
  await safeWrite(() =>
    db.transaction('rw', [db.exams, db.examMarks], async () => {
      const marks = await db.examMarks.where('examId').equals(id).toArray();
      await db.examMarks.bulkDelete(marks.map((mark) => mark.id));
      await db.exams.delete(id);
    }),
  );
  clearExamDraft(id);
}

/* --------------------------- subject library -------------------------- */

export async function listSubjects(): Promise<Subject[]> {
  const rows = await db.subjects.toArray();
  return rows
    .map(cleanSubject)
    .filter((row): row is Subject => Boolean(row))
    .sort((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true }));
}

export async function addSubject(name: string): Promise<Subject> {
  const trimmed = name.trim();
  if (!trimmed) throw new Error('Subject name is required.');
  if (trimmed.length > 40) throw new Error('Subject name must be 40 characters or fewer.');
  return safeWrite(() =>
    db.transaction('rw', [db.subjects], async () => {
      const subjects = (await db.subjects.toArray())
        .map(cleanSubject)
        .filter((row): row is Subject => Boolean(row));
      if (subjects.some((row) => row.name.trim().toLowerCase() === trimmed.toLowerCase())) {
        throw new Error(`"${trimmed}" already exists in the subject library.`);
      }
      const now = Date.now();
      const record: Subject = { id: uid('sub'), name: trimmed, createdAt: now, updatedAt: now };
      await db.subjects.add(record);
      return record;
    }),
  );
}

export async function renameSubject(id: string, name: string): Promise<void> {
  const trimmed = name.trim();
  if (!trimmed) throw new Error('Subject name is required.');
  if (trimmed.length > 40) throw new Error('Subject name must be 40 characters or fewer.');
  await safeWrite(() =>
    db.transaction('rw', [db.subjects], async () => {
      const raw = await db.subjects.get(id);
      const subject = raw ? cleanSubject(raw) : null;
      if (!subject) throw new Error('Subject not found.');
      const subjects = (await db.subjects.toArray())
        .map(cleanSubject)
        .filter((row): row is Subject => Boolean(row));
      if (
        subjects.some(
          (row) => row.id !== id && row.name.trim().toLowerCase() === trimmed.toLowerCase(),
        )
      ) {
        throw new Error(`"${trimmed}" already exists in the subject library.`);
      }
      // Only the library entry changes. Exam subject snapshots stay untouched.
      await db.subjects.put({ ...subject, name: trimmed, updatedAt: Date.now() });
    }),
  );
}

/* -------------------------------- marks ------------------------------- */

export async function listExamMarks(examId: string): Promise<ExamMark[]> {
  const rows = await db.examMarks.where('examId').equals(examId).toArray();
  return rows
    .map(cleanMark)
    .filter((row): row is ExamMark => row !== null && row.examId === examId);
}

export type MarkCellInput =
  | { studentId: string; status: 'blank' }
  | { studentId: string; status: 'absent' }
  | { studentId: string; status: 'entered'; marks: number };

interface PreparedMarks {
  puts: ExamMark[];
  deletes: string[];
}

function prepareSubjectMarks(
  exam: ExamRecord,
  subjectId: string,
  cells: MarkCellInput[],
  now: number,
): PreparedMarks {
  const subject = exam.subjects.find((row) => row.subjectId === subjectId);
  if (!subject) throw new Error('That subject is not part of this exam.');
  const studentMap = new Map(exam.students.map((student) => [student.studentId, student]));
  const byStudent = new Map<string, MarkCellInput>();
  for (const cell of cells) byStudent.set(cell.studentId, cell);

  const puts: ExamMark[] = [];
  const deletes: string[] = [];
  for (const [studentId, cell] of byStudent) {
    const student = studentMap.get(studentId);
    if (!student) throw new Error('A mark was sent for a student who is not in this exam.');
    const id = examMarkId(exam.id, studentId, subjectId);
    if (cell.status === 'blank') {
      deletes.push(id);
      continue;
    }
    if (cell.status === 'absent') {
      puts.push({
        id,
        examId: exam.id,
        studentId,
        subjectId,
        status: 'absent',
        marks: null,
        updatedAt: now,
      });
      continue;
    }
    const marks = Number(cell.marks);
    if (!Number.isFinite(marks) || marks < 0) {
      throw new Error(`Enter a valid mark for ${student.name} in ${subject.name}.`);
    }
    if (marks > subject.maxMarks) {
      throw new Error(
        `Marks for ${student.name} in ${subject.name} cannot be more than ${subject.maxMarks}.`,
      );
    }
    puts.push({
      id,
      examId: exam.id,
      studentId,
      subjectId,
      status: 'entered',
      marks: Math.round(marks * 100) / 100,
      updatedAt: now,
    });
  }
  return { puts, deletes };
}

/**
 * Saves one subject's marks for an exam. Only rows for this exam and this
 * subject are written or removed, so other subjects are never overwritten.
 * Blank cells delete the saved row instead of storing zero.
 */
export async function saveSubjectMarks(
  examId: string,
  subjectId: string,
  cells: MarkCellInput[],
): Promise<{ saved: number; cleared: number }> {
  return safeWrite(() =>
    db.transaction('rw', [db.exams, db.examMarks], async () => {
      const raw = await db.exams.get(examId);
      const exam = raw ? cleanExam(raw) : null;
      if (!exam) throw new Error('Exam not found.');
      const prepared = prepareSubjectMarks(exam, subjectId, cells, Date.now());
      if (prepared.deletes.length) await db.examMarks.bulkDelete(prepared.deletes);
      if (prepared.puts.length) await db.examMarks.bulkPut(prepared.puts);
      return { saved: prepared.puts.length, cleared: prepared.deletes.length };
    }),
  );
}

/** Saves every subject of an exam in one transaction. */
export async function saveAllMarks(
  examId: string,
  bySubject: Record<string, MarkCellInput[]>,
): Promise<number> {
  return safeWrite(() =>
    db.transaction('rw', [db.exams, db.examMarks], async () => {
      const raw = await db.exams.get(examId);
      const exam = raw ? cleanExam(raw) : null;
      if (!exam) throw new Error('Exam not found.');
      const validSubjectIds = new Set(exam.subjects.map((subject) => subject.subjectId));
      for (const subjectId of Object.keys(bySubject)) {
        if (!validSubjectIds.has(subjectId)) throw new Error('A subject is not part of this exam.');
      }
      const now = Date.now();
      const puts: ExamMark[] = [];
      const deletes: string[] = [];
      for (const subject of exam.subjects) {
        const prepared = prepareSubjectMarks(
          exam,
          subject.subjectId,
          bySubject[subject.subjectId] ?? [],
          now,
        );
        puts.push(...prepared.puts);
        deletes.push(...prepared.deletes);
      }
      if (deletes.length) await db.examMarks.bulkDelete(deletes);
      if (puts.length) await db.examMarks.bulkPut(puts);
      return puts.length;
    }),
  );
}

/* ----------------------------- marks drafts --------------------------- */

function draftKey(examId: string): string {
  return `tuitionbook:exam-draft:${examId}`;
}

/** Reads an unsaved draft safely. Bad or corrupted data returns null. */
export function loadExamDraft(examId: string): ExamDraft | null {
  try {
    if (typeof window === 'undefined') return null;
    const raw = window.localStorage.getItem(draftKey(examId));
    if (!raw) return null;
    const parsed = JSON.parse(raw) as unknown;
    if (!isObject(parsed) || !isObject(parsed.cells)) return null;
    const cells: Record<string, { raw: string; absent: boolean }> = {};
    for (const [key, value] of Object.entries(parsed.cells)) {
      if (!isObject(value)) continue;
      cells[key] = {
        raw: typeof value.raw === 'string' ? value.raw : '',
        absent: value.absent === true,
      };
    }
    return { savedAt: finiteNumber(parsed.savedAt) ?? 0, cells };
  } catch {
    return null;
  }
}

export function saveExamDraft(examId: string, draft: ExamDraft): boolean {
  try {
    if (typeof window === 'undefined') return false;
    window.localStorage.setItem(draftKey(examId), JSON.stringify(draft));
    return true;
  } catch {
    return false;
  }
}

export function clearExamDraft(examId: string): void {
  try {
    if (typeof window === 'undefined') return;
    window.localStorage.removeItem(draftKey(examId));
  } catch {
    // Storage may be blocked; a failed draft cleanup is harmless.
  }
}
