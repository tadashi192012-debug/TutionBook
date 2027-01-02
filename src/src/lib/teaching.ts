import { db } from './db';
import { createBatch, ensureClasses, prunePlanClasses } from './repo';
import type { PortalClass } from './portal';

/**
 * What a tutor teaches and when — asked once during setup.
 *
 * From the two class ends and the two times, the classes are added and each
 * class gets one batch named after the teaching slot. Nothing is ever added
 * twice: a class or batch that is already there is simply left alone.
 */
export const GRADE_OPTIONS = Array.from({ length: 12 }, (_, index) => `Class ${index + 1}`);

export interface TeachingPlan {
  fromClass: string;
  toClass: string;
  /** HH:MM, 24-hour, straight from a time input. */
  startTime: string;
  endTime: string;
  extraClasses: string[];
}

const KEY = 'recult:teaching:v2';

function cleanPlan(value: Partial<TeachingPlan> | null): TeachingPlan | null {
  if (!value) return null;
  const fromClass = typeof value.fromClass === 'string' ? value.fromClass : '';
  const toClass = typeof value.toClass === 'string' ? value.toClass : '';
  const startTime = typeof value.startTime === 'string' ? value.startTime : '';
  const endTime = typeof value.endTime === 'string' ? value.endTime : '';
  if (!fromClass && !toClass) return null;
  return {
    fromClass,
    toClass,
    startTime,
    endTime,
    extraClasses: Array.isArray(value.extraClasses)
      ? value.extraClasses.filter((name): name is string => typeof name === 'string' && name.trim() !== '')
      : [],
  };
}

export function readTeachingPlan(): TeachingPlan | null {
  try {
    const raw = window.localStorage.getItem(KEY);
    if (!raw) return null;
    return cleanPlan(JSON.parse(raw) as Partial<TeachingPlan> | null);
  } catch {
    return null;
  }
}

export function writeTeachingPlan(plan: TeachingPlan): void {
  try {
    window.localStorage.setItem(KEY, JSON.stringify(plan));
  } catch {
    // A blocked store only means the plan is asked for again next visit.
  }
}

function gradeOf(name: string): number | null {
  const match = /^class\s*(\d{1,2})$/i.exec(name.trim());
  if (!match) return null;
  const grade = Number(match[1]);
  return Number.isInteger(grade) && grade >= 1 && grade <= 12 ? grade : null;
}

/** The classic grade names inside the two ends, plus anything added by hand. */
export function planClassNames(plan: TeachingPlan): string[] {
  const names: string[] = [];
  const from = gradeOf(plan.fromClass);
  const to = gradeOf(plan.toClass);
  if (from !== null && to !== null) {
    const low = Math.min(from, to);
    const high = Math.max(from, to);
    for (let grade = low; grade <= high; grade += 1) names.push(`Class ${grade}`);
  } else {
    if (plan.fromClass.trim()) names.push(plan.fromClass.trim());
    if (plan.toClass.trim()) names.push(plan.toClass.trim());
  }
  for (const extra of plan.extraClasses) {
    if (extra.trim()) names.push(extra.trim());
  }
  const seen = new Set<string>();
  return names.filter((name) => {
    const key = name.trim().toLowerCase();
    if (!key || seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}

/** "16:00" → "4:00 PM". */
export function timeLabel(value: string): string {
  const [hourPart, minutePart] = value.split(':');
  const hour = Number(hourPart);
  if (!Number.isFinite(hour) || !hourPart) return '';
  const minute = Number(minutePart ?? 0);
  const suffix = hour >= 12 ? 'PM' : 'AM';
  const twelve = hour % 12 === 0 ? 12 : hour % 12;
  return `${twelve}${minute ? `:${String(minute).padStart(2, '0')}` : ''} ${suffix}`;
}

/** "4:00 PM – 9:00 PM" — the batch name. */
export function planSchedule(plan: TeachingPlan): string {
  const start = timeLabel(plan.startTime);
  const end = timeLabel(plan.endTime);
  return start && end ? `${start} – ${end}` : '';
}

/**
 * Adds the plan to this browser: every class in the range, and one batch per
 * class named after the teaching slot. Existing names are kept as they are, so
 * running this twice never duplicates anything.
 */
export async function applyTeachingPlan(plan: TeachingPlan): Promise<void> {
  const names = planClassNames(plan);
  // Every class in the range is added in one write, so changing the range and
  // pressing Continue never waits on one save per class.
  await ensureClasses(names);
  // Old default grades outside the chosen range are removed when unused, so
  // the range chosen here is the class list used everywhere in the app.
  await prunePlanClasses(names);
  const schedule = planSchedule(plan);
  if (!schedule) return;
  const existing = await db.classes.toArray();
  const byName = new Map(existing.map((row) => [row.name.trim().toLowerCase(), row]));

  for (const name of names) {
    const row = byName.get(name.toLowerCase());
    if (!row) continue;
    const batches = await db.batches.where('classId').equals(row.id).toArray();
    if (batches.some((batch) => batch.name.trim().toLowerCase() === schedule.toLowerCase())) {
      continue;
    }
    try {
      await createBatch(row.id, schedule);
    } catch {
      // Already there under that name — nothing to add.
    }
  }
}

/** The class and batch names a student may pick from the shared link. */
export async function buildPortalClasses(plan: TeachingPlan | null): Promise<PortalClass[]> {
  const [classes, batches] = await Promise.all([db.classes.toArray(), db.batches.toArray()]);
  const wanted = plan
    ? new Set(planClassNames(plan).map((name) => name.trim().toLowerCase()))
    : null;
  return classes
    .filter((row) => !wanted || wanted.has(row.name.trim().toLowerCase()))
    .sort((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true }))
    .map((row) => ({
      name: row.name,
      batches: batches
        .filter((batch) => batch.classId === row.id)
        .map((batch) => batch.name)
        .sort((a, b) => a.localeCompare(b, undefined, { numeric: true })),
    }));
}
