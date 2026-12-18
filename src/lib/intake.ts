import { addDoc, collection, deleteDoc, doc, getDocs, query, orderBy } from 'firebase/firestore';
import { firestore } from './firestore';
import { createStudent, STUDENT_NAME_MAX } from './repo';
import { classFeeFor } from './classFees';
import { db } from './db';

/**
 * Registrations that travel from a student's phone to the teacher's browser.
 *
 * A student's entry is written to Firestore once, then copied into this
 * browser's IndexedDB and deleted from Firestore straight away. Nothing is kept
 * on the server, which is what keeps the whole thing inside the free Firebase
 * plan — and means the teacher's records stay local, as they always have.
 */
export interface Intake {
  id: string;
  name: string;
  className: string;
  batchName: string;
  phone: string;
  guardianName: string;
  createdAt: number;
}

export interface IntakeDraft {
  name: string;
  className: string;
  batchName: string;
  phone: string;
  guardianName: string;
}

function requireFirestore() {
  if (!firestore) {
    throw new Error('The shared link is not set up in this build. Ask for a new version of the app.');
  }
  return firestore;
}

export const INTAKE_NAME_MAX = 40;

/** A student sends this from their own phone. */
export async function submitIntake(code: string, draft: IntakeDraft): Promise<void> {
  const database = requireFirestore();
  await addDoc(collection(database, 'portals', code.toLowerCase(), 'submissions'), {
    name: draft.name.trim(),
    className: draft.className.trim(),
    batchName: draft.batchName.trim(),
    phone: draft.phone.trim(),
    guardianName: draft.guardianName.trim(),
    createdAt: Date.now(),
  });
}

/** Everything still waiting on the server for this link. */
export async function listIntake(code: string): Promise<Intake[]> {
  const database = requireFirestore();
  const snapshot = await getDocs(
    query(collection(database, 'portals', code.toLowerCase(), 'submissions'), orderBy('createdAt', 'asc')),
  );
  return snapshot.docs.map((entry) => {
    const data = entry.data() as Partial<Intake> & { classBatch?: string };
    const legacy = typeof data.classBatch === 'string' ? data.classBatch.trim() : '';
    return {
      id: entry.id,
      name: typeof data.name === 'string' ? data.name : '',
      className: typeof data.className === 'string' && data.className.trim() ? data.className : legacy,
      batchName: typeof data.batchName === 'string' ? data.batchName : '',
      phone: typeof data.phone === 'string' ? data.phone : '',
      guardianName: typeof data.guardianName === 'string' ? data.guardianName : '',
      createdAt: typeof data.createdAt === 'number' ? data.createdAt : 0,
    };
  });
}

async function removeIntake(code: string, id: string): Promise<void> {
  const database = requireFirestore();
  await deleteDoc(doc(database, 'portals', code.toLowerCase(), 'submissions', id));
}

export interface PullResult {
  added: number;
  skipped: number;
  failed: number;
}

/**
 * Copy every waiting registration into this browser, then delete it from
 * Firestore. A row is only removed from the server once it is safely in the
 * local database, so a dropped connection never loses a student.
 */
export async function pullIntake(code: string): Promise<PullResult> {
  const waiting = await listIntake(code);
  const result: PullResult = { added: 0, skipped: 0, failed: 0 };
  const [classes, batches] = await Promise.all([db.classes.toArray(), db.batches.toArray()]);

  for (const row of waiting) {
    const name = row.name.trim();
    if (!name) {
      await removeIntake(code, row.id);
      continue;
    }
    // The student picked a class and batch by name; match them to this
    // browser's own copies so the row lands in the right group.
    const classRow = row.className
      ? classes.find(
          (item) => item.name.trim().toLowerCase() === row.className.trim().toLowerCase(),
        )
      : undefined;
    const batchRow =
      classRow && row.batchName
        ? batches.find(
            (item) =>
              item.classId === classRow.id &&
              item.name.trim().toLowerCase() === row.batchName.trim().toLowerCase(),
          )
        : undefined;

    const trimmed = name.length > STUDENT_NAME_MAX ? name.slice(0, STUDENT_NAME_MAX).trim() : name;
    const noteParts = ['Added from the student link'];
    if (row.className) {
      noteParts.push(
        `Class/batch: ${row.className}${row.batchName ? ` · ${row.batchName}` : ''}`,
      );
    }
    if (trimmed !== name) noteParts.push(`Full name: ${name}`);
    try {
      await createStudent({
        name: trimmed,
        guardianName: row.guardianName,
        guardianPhone: row.phone,
        classId: classRow?.id ?? null,
        batchId: batchRow?.id ?? null,
        // The fee the tutor set up for this class, so nobody has to type it
        // again for a student who registered through the link.
        monthlyFee: classFeeFor(classRow?.name),
        note: noteParts.join(' · '),
      });
      result.added += 1;
      await removeIntake(code, row.id);
    } catch (error) {
      const message = error instanceof Error ? error.message : '';
      // A student who registers twice already exists here — that is not a
      // failure, and the duplicate can safely leave the server.
      if (message.toLowerCase().includes('already exists')) {
        result.skipped += 1;
        try {
          await removeIntake(code, row.id);
        } catch {
          result.failed += 1;
        }
      } else {
        result.failed += 1;
      }
    }
  }

  return result;
}

/** How many students in this browser came in through the link. */
export async function countFromLink(): Promise<number> {
  const rows = await db.students.toArray();
  return rows.filter((row) => (row.note ?? '').startsWith('Added from the student link')).length;
}
