/**
 * Write side — every database change in the app goes through this file.
 *
 * Screens never call Dexie directly, so the rules live in one place:
 * - a student always gets a code and a current-month fee record
 * - a month's fee records are generated exactly once
 * - payments are attached to the month's fee record
 * - deleting a student deletes their fee records and payments with them
 *
 * Each operation is wrapped in safeWrite(), so a storage failure becomes a
 * readable error instead of a silent loss.
 */

import { db, safeWrite } from './db';
import { saveCurrentTeacher } from './teachers';
import { todayISO } from './date';
import { invoiceId } from './ids';
import type {
  AppSettings,
  Batch,
  Invoice,
  Payment,
  PaymentMethod,
  Student,
  StudentStatus,
  TuitionClass,
} from './types';

function uid(prefix: string): string {
  const random =
    typeof crypto !== 'undefined' && 'randomUUID' in crypto
      ? crypto.randomUUID()
      : `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
  return `${prefix}_${random}`;
}

/* ----------------------------- students ----------------------------- */

export async function nextStudentCode(): Promise<string> {
  const students = await db.students.toArray();
  let max = 0;
  for (const student of students) {
    const match = /(\d+)\s*$/.exec(student.code ?? '');
    if (match) max = Math.max(max, Number(match[1]));
  }
  return `STU-${String(max + 1).padStart(4, '0')}`;
}

/** Names have to fit one row on the home screen, so they are capped. */
export const STUDENT_NAME_MAX = 16;

/** Case-insensitive, so "rahim" and "Rahim" can never both exist. */
async function assertNameFree(name: string, exceptId?: string): Promise<void> {
  const key = name.toLowerCase();
  const students = await db.students.toArray();
  if (students.some((row) => row.id !== exceptId && row.name.trim().toLowerCase() === key)) {
    throw new Error(`"${name}" already exists — pick a different name.`);
  }
}

export interface StudentDraft {
  id?: string;
  name: string;
  guardianName?: string;
  guardianPhone?: string;
  classId?: string | null;
  batchId?: string | null;
  monthlyFee?: number;
  joinDate?: string;
  status?: StudentStatus;
  note?: string;
}

export async function createStudent(draft: StudentDraft, code?: string): Promise<Student> {
  const name = draft.name.trim();
  if (!name) throw new Error('Student name is required.');
  if (name.length > STUDENT_NAME_MAX) {
    throw new Error(`Student name must be ${STUDENT_NAME_MAX} characters or fewer.`);
  }
  await assertNameFree(name);
  const now = Date.now();
  const student: Student = {
    id: draft.id ?? uid('stu'),
    code: code ?? (await nextStudentCode()),
    name,
    guardianName: draft.guardianName?.trim() ?? '',
    guardianPhone: draft.guardianPhone?.trim() ?? '',
    classId: draft.classId ?? null,
    batchId: draft.batchId ?? null,
    monthlyFee: Math.max(0, Number(draft.monthlyFee ?? 0)),
    joinDate: draft.joinDate || todayISO(),
    status: draft.status ?? 'active',
    note: draft.note ?? '',
    createdAt: now,
    updatedAt: now,
  };
  await safeWrite(async () => {
    await db.transaction('rw', [db.students, db.invoices], async () => {
      await db.students.add(student);
      // A new student immediately gets the current month's fee record so the
      // home screen shows a real balance straight away.
      const month = todayISO().slice(0, 7);
      if (student.monthlyFee > 0 && student.joinDate.slice(0, 7) <= month) {
        const existing = await db.invoices.get(invoiceId(student.id, month));
        if (!existing) {
          await db.invoices.add({
            id: invoiceId(student.id, month),
            studentId: student.id,
            month,
            amountDue: student.monthlyFee,
            createdAt: now,
            note: '',
          });
        }
      }
    });
  });
  return student;
}

export async function updateStudent(id: string, patch: Partial<Student>): Promise<void> {
  if (patch.name !== undefined) {
    const name = patch.name.trim();
    if (!name) throw new Error('Student name cannot be empty.');
    if (name.length > STUDENT_NAME_MAX) {
      throw new Error(`Student name must be ${STUDENT_NAME_MAX} characters or fewer.`);
    }
    await assertNameFree(name, id);
  }
  await safeWrite(async () => {
    const current = await db.students.get(id);
    if (!current) throw new Error('Student not found.');
    await db.students.put({
      ...current,
      ...patch,
      name: patch.name !== undefined ? patch.name.trim() : current.name,
      monthlyFee: patch.monthlyFee !== undefined ? Math.max(0, Number(patch.monthlyFee)) : current.monthlyFee,
      updatedAt: Date.now(),
    });
  });
}

export async function updateStudents(ids: string[], patch: Partial<Student>): Promise<void> {
  if (!ids.length) return;
  await safeWrite(() =>
    db.transaction('rw', db.students, async () => {
      const rows = await db.students.bulkGet(ids);
      const updates = rows
        .filter((row): row is Student => Boolean(row))
        .map((row) => ({ ...row, ...patch, updatedAt: Date.now() }));
      await db.students.bulkPut(updates);
    }),
  );
}

export async function duplicateStudents(ids: string[]): Promise<number> {
  if (!ids.length) return 0;
  const rows = await db.students.bulkGet(ids);
  const originals = rows.filter((row): row is Student => Boolean(row));
  if (!originals.length) return 0;
  const now = Date.now();
  let counter = 0;
  const codeSeed = Number((/(\d+)\s*$/.exec(await nextStudentCode()) ?? [0, '1'])[1]);
  const copies: Student[] = originals.map((row, index) => {
    counter += 1;
    return {
      ...row,
      id: uid('stu'),
      code: `STU-${String(codeSeed + index).padStart(4, '0')}`,
      name: `${row.name} (copy${counter > 1 ? ` ${counter}` : ''})`,
      createdAt: now,
      updatedAt: now,
    };
  });
  await safeWrite(() => db.students.bulkAdd(copies));
  return copies.length;
}

export async function deleteStudents(ids: string[]): Promise<void> {
  if (!ids.length) return;
  await safeWrite(() =>
    db.transaction('rw', [db.students, db.invoices, db.payments], async () => {
      const invoices = await db.invoices.where('studentId').anyOf(ids).toArray();
      const invoiceIds = invoices.map((invoice) => invoice.id);
      await db.invoices.bulkDelete(invoiceIds);
      const paymentsByStudent = await db.payments.where('studentId').anyOf(ids).toArray();
      const paymentsByInvoice = invoiceIds.length
        ? await db.payments.where('invoiceId').anyOf(invoiceIds).toArray()
        : [];
      const paymentIds = new Set([...paymentsByStudent, ...paymentsByInvoice].map((p) => p.id));
      await db.payments.bulkDelete([...paymentIds]);
      await db.students.bulkDelete(ids);
    }),
  );
}

/* ----------------------------- fee records -------------------------- */

export interface EnsureInvoicesResult {
  created: number;
  month: string;
}

/**
 * Idempotent monthly fee generation.
 * Deterministic ids + a unique [studentId+month] index mean running this on
 * every page load can never duplicate a record or change an old amount.
 */
export async function ensureInvoicesForMonth(
  month: string,
  students?: Student[],
): Promise<EnsureInvoicesResult> {
  const list = students ?? (await db.students.toArray()).filter((student) => student.status === 'active');
  const eligible = list.filter(
    (student) => student.status === 'active' && student.joinDate.slice(0, 7) <= month,
  );
  if (!eligible.length) return { created: 0, month };

  const ids = eligible.map((student) => invoiceId(student.id, month));
  const existing = await db.invoices.bulkGet(ids);
  const fallback = await defaultFee();
  const now = Date.now();
  const missing: Invoice[] = [];
  eligible.forEach((student, index) => {
    if (existing[index]) return;
    missing.push({
      id: ids[index],
      studentId: student.id,
      month,
      // A student added with just a name falls back to the default fee from
      // Settings, so the month still carries a real due amount.
      amountDue: Math.max(0, student.monthlyFee || fallback),
      createdAt: now,
      note: '',
    });
  });
  if (!missing.length) return { created: 0, month };
  await safeWrite(() => db.invoices.bulkPut(missing));
  return { created: missing.length, month };
}

/* ----------------------------- payments ----------------------------- */

export interface PaymentDraft {
  studentId: string;
  month: string;
  amount: number;
  method: PaymentMethod;
  paidAt?: string;
  note?: string;
}

async function nextReceiptNo(): Promise<string> {
  const count = await db.payments.count();
  const stamp = new Date();
  const prefix = `${String(stamp.getFullYear()).slice(2)}${String(stamp.getMonth() + 1).padStart(2, '0')}`;
  return `R-${prefix}-${String(count + 1).padStart(4, '0')}`;
}

/** The default monthly fee from Settings, used when a student has none. */
async function defaultFee(): Promise<number> {
  const settings = await db.settings.get('app');
  return Math.max(0, Number(settings?.defaultFee ?? 0));
}

export async function recordPayment(draft: PaymentDraft): Promise<Payment> {
  const amount = Math.round(Number(draft.amount) * 100) / 100;
  if (!Number.isFinite(amount) || amount <= 0) {
    throw new Error('Enter a payment amount greater than zero.');
  }
  if (!draft.studentId) throw new Error('Choose a student first.');
  const paidAt = draft.paidAt || todayISO();
  const month = draft.month;
  const fallback = await defaultFee();

  return safeWrite(() =>
    db.transaction('rw', [db.students, db.invoices, db.payments], async () => {
      const student = await db.students.get(draft.studentId);
      if (!student) throw new Error('Student not found.');
      const id = invoiceId(student.id, month);
      let invoice = await db.invoices.get(id);
      if (!invoice) {
        invoice = {
          id,
          studentId: student.id,
          month,
          amountDue: Math.max(0, student.monthlyFee || fallback),
          createdAt: Date.now(),
          note: '',
        };
        await db.invoices.add(invoice);
      }
      const record: Payment = {
        id: uid('pay'),
        studentId: student.id,
        invoiceId: id,
        month,
        amount,
        method: draft.method,
        paidAt,
        note: draft.note?.trim() ?? '',
        receiptNo: await nextReceiptNo(),
        createdAt: Date.now(),
      };
      await db.payments.add(record);
      return record;
    }),
  );
}

export async function deletePayment(id: string): Promise<void> {
  await safeWrite(() => db.payments.delete(id));
}

/**
 * Set the fee recorded for one student's month, and remember it as the
 * student's standing fee so the following months are generated with it too.
 */
export async function setMonthFee(
  studentId: string,
  month: string,
  amount: number,
): Promise<void> {
  const value = Math.round(Math.max(0, Number(amount)) * 100) / 100;
  if (!Number.isFinite(value) || value <= 0) {
    throw new Error('Enter a fee amount greater than zero.');
  }
  await safeWrite(() =>
    db.transaction('rw', [db.students, db.invoices], async () => {
      const student = await db.students.get(studentId);
      if (!student) throw new Error('Student not found.');
      const id = invoiceId(studentId, month);
      const existing = await db.invoices.get(id);
      if (existing) {
        if (existing.amountDue !== value) {
          await db.invoices.put({ ...existing, amountDue: value });
        }
      } else {
        await db.invoices.add({
          id,
          studentId,
          month,
          amountDue: value,
          createdAt: Date.now(),
          note: '',
        });
      }
      if (student.monthlyFee !== value) {
        await db.students.put({ ...student, monthlyFee: value, updatedAt: Date.now() });
      }
    }),
  );
}

/** Undo every payment recorded against one student's month. */
export async function clearMonthPayments(studentId: string, month: string): Promise<number> {
  const id = invoiceId(studentId, month);
  return safeWrite(() =>
    db.transaction('rw', db.payments, async () => {
      const payments = await db.payments.where('invoiceId').equals(id).toArray();
      await db.payments.bulkDelete(payments.map((payment) => payment.id));
      return payments.length;
    }),
  );
}

/* ------------------------- classes & batches ------------------------ */

/**
 * Adds any class name that is not there yet in one write. Missing classes are
 * added with a single bulk add so a range of new classes never waits on one
 * save per class.
 */
export async function ensureClasses(names: string[]): Promise<void> {
  const wanted: string[] = [];
  const seen = new Set<string>();
  for (const raw of names) {
    const name = raw.trim();
    if (!name) continue;
    const key = name.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    wanted.push(name);
  }
  if (!wanted.length) return;
  await safeWrite(() =>
    db.transaction('rw', db.classes, async () => {
      const existing = await db.classes.toArray();
      const have = new Set(existing.map((row) => row.name.trim().toLowerCase()));
      const missing = wanted.filter((name) => !have.has(name.toLowerCase()));
      if (!missing.length) return;
      const now = Date.now();
      await db.classes.bulkAdd(missing.map((name) => ({ id: uid('cls'), name, createdAt: now })));
    }),
  );
}

/**
 * Drops old automatic grade classes (Class 1, Class 2, …) that sit outside the
 * teacher's chosen range and that no student or batch uses. A class made by
 * hand, or one that holds records, is never touched.
 */
export async function prunePlanClasses(names: string[]): Promise<void> {
  const keep = new Set(names.map((name) => name.trim().toLowerCase()).filter(Boolean));
  if (!keep.size) return;
  await safeWrite(() =>
    db.transaction('rw', [db.classes, db.batches, db.students], async () => {
      const existing = await db.classes.toArray();
      const drop: string[] = [];
      for (const row of existing) {
        const key = row.name.trim().toLowerCase();
        if (keep.has(key) || !/^class\s+\d{1,2}$/.test(key)) continue;
        const [studentCount, batchCount] = await Promise.all([
          db.students.where('classId').equals(row.id).count(),
          db.batches.where('classId').equals(row.id).count(),
        ]);
        if (studentCount === 0 && batchCount === 0) drop.push(row.id);
      }
      if (drop.length) await db.classes.bulkDelete(drop);
    }),
  );
}

export async function createClass(name: string): Promise<TuitionClass> {
  const trimmed = name.trim();
  if (!trimmed) throw new Error('Class name is required.');
  const existing = await db.classes.toArray();
  if (existing.some((row) => row.name.toLowerCase() === trimmed.toLowerCase())) {
    throw new Error(`"${trimmed}" already exists.`);
  }
  const record: TuitionClass = { id: uid('cls'), name: trimmed, createdAt: Date.now() };
  await safeWrite(() => db.classes.add(record));
  return record;
}

export async function renameClass(id: string, name: string): Promise<void> {
  const trimmed = name.trim();
  if (!trimmed) throw new Error('Class name is required.');
  await safeWrite(() => db.classes.update(id, { name: trimmed }));
}

export async function deleteClass(id: string): Promise<void> {
  await safeWrite(() =>
    db.transaction('rw', [db.classes, db.batches, db.students], async () => {
      const batches = await db.batches.where('classId').equals(id).toArray();
      await db.batches.bulkDelete(batches.map((batch) => batch.id));
      const students = await db.students.where('classId').equals(id).toArray();
      await db.students.bulkPut(
        students.map((student) => ({ ...student, classId: null, batchId: null, updatedAt: Date.now() })),
      );
      await db.classes.delete(id);
    }),
  );
}

export async function createBatch(classId: string, name: string, schedule = ''): Promise<Batch> {
  const trimmed = name.trim();
  if (!trimmed) throw new Error('Batch name is required.');
  if (!classId) throw new Error('Choose a class for this batch.');
  const record: Batch = {
    id: uid('bat'),
    classId,
    name: trimmed,
    schedule: schedule.trim(),
    createdAt: Date.now(),
  };
  await safeWrite(() => db.batches.add(record));
  return record;
}

export async function updateBatch(id: string, patch: Partial<Batch>): Promise<void> {
  await safeWrite(() => db.batches.update(id, { ...patch, name: patch.name?.trim() }));
}

export async function deleteBatch(id: string): Promise<void> {
  await safeWrite(() =>
    db.transaction('rw', [db.batches, db.students], async () => {
      const students = await db.students.where('batchId').equals(id).toArray();
      await db.students.bulkPut(
        students.map((student) => ({ ...student, batchId: null, updatedAt: Date.now() })),
      );
      await db.batches.delete(id);
    }),
  );
}

/* ------------------------------ settings ---------------------------- */

export async function saveSettings(patch: Partial<AppSettings>): Promise<void> {
  await safeWrite(async () => {
    const current = (await db.settings.get('app')) ?? { id: 'app' as const };
    await db.settings.put({
      ...current,
      ...patch,
      id: 'app',
      updatedAt: Date.now(),
    } as AppSettings);
  });

  // Mirror the teacher's details to the owner dashboard, in the background.
  const teacher: { name?: string; institute?: string; phone?: string; altPhone?: string } = {};
  if (typeof patch.tutorName === 'string') teacher.name = patch.tutorName;
  if (typeof patch.instituteName === 'string') teacher.institute = patch.instituteName;
  if (typeof patch.phone === 'string') teacher.phone = patch.phone;
  if (typeof patch.altPhone === 'string') teacher.altPhone = patch.altPhone;
  if (Object.keys(teacher).length > 0) saveCurrentTeacher(teacher);
}

/* ------------------------------ first run --------------------------- */

/**
 * School classes are part of the app, not something a tutor should have to
 * create. Class 3–11 are seeded once; custom names already in the database are
 * left untouched.
 *
 * Runs inside one transaction and re-reads first, so a double-mounted first
 * run can never seed the grades twice. Any duplicate copies an earlier run
 * already left behind are dropped when nothing refers to them, so a class list
 * never shows the same class twice.
 */
export async function ensureGradeClasses(): Promise<void> {
  // The class range chosen during setup is the default for the whole book.
  // Loaded on demand so this file does not import the teaching helpers at the
  // top (they import this file).
  const { readTeachingPlan, planClassNames } = await import('./teaching');
  const plan = readTeachingPlan();
  const planned = plan ? planClassNames(plan) : null;

  await safeWrite(() =>
    db.transaction('rw', [db.classes, db.batches, db.students], async () => {
      const existing = await db.classes.toArray();
      const groups = new Map<string, TuitionClass[]>();
      for (const row of existing) {
        const key = row.name.trim().toLowerCase();
        const list = groups.get(key);
        if (list) list.push(row);
        else groups.set(key, [row]);
      }

      const unused: string[] = [];
      for (const group of groups.values()) {
        if (group.length < 2) continue;
        const scored = [];
        for (const row of group) {
          const [studentCount, batchCount] = await Promise.all([
            db.students.where('classId').equals(row.id).count(),
            db.batches.where('classId').equals(row.id).count(),
          ]);
          scored.push({ row, studentCount, batchCount });
        }
        // Keep the copy students actually use; delete only empty duplicates.
        scored.sort(
          (a, b) => b.studentCount - a.studentCount || a.row.createdAt - b.row.createdAt,
        );
        for (const item of scored.slice(1)) {
          if (item.studentCount === 0 && item.batchCount === 0) unused.push(item.row.id);
        }
      }
      if (unused.length) await db.classes.bulkDelete(unused);

      const current = await db.classes.toArray();
      const names = new Set(current.map((row) => row.name.trim().toLowerCase()));
      const now = Date.now();

      if (planned) {
        // Only the classes the teacher picked belong in this book.
        const missing = planned.filter((name) => !names.has(name.trim().toLowerCase()));
        if (missing.length) {
          await db.classes.bulkAdd(missing.map((name) => ({ id: uid('cls'), name, createdAt: now })));
        }
        // Remove old default grades that are outside the chosen range and unused.
        const keep = new Set(planned.map((name) => name.trim().toLowerCase()));
        const drop: string[] = [];
        for (const row of current) {
          const key = row.name.trim().toLowerCase();
          if (keep.has(key) || !/^class\s+\d{1,2}$/.test(key)) continue;
          const [studentCount, batchCount] = await Promise.all([
            db.students.where('classId').equals(row.id).count(),
            db.batches.where('classId').equals(row.id).count(),
          ]);
          if (studentCount === 0 && batchCount === 0) drop.push(row.id);
        }
        if (drop.length) await db.classes.bulkDelete(drop);
        return;
      }

      const missing = Array.from({ length: 9 }, (_, index) => `Class ${index + 3}`).filter(
        (name) => !names.has(name.toLowerCase()),
      );
      if (!missing.length) return;
      await db.classes.bulkAdd(missing.map((name) => ({ id: uid('cls'), name, createdAt: now })));
    }),
  );
}
