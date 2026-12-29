/**
 * Student registrations saved on the device while offline. Kept in its own
 * small module (no Firebase import), so the app can check for waiting entries
 * without downloading the Firebase SDK on first paint.
 */
export interface QueuedIntake {
  id: string;
  code: string;
  draft: {
    name: string;
    className: string;
    batchName: string;
    phone: string;
    guardianName: string;
  };
  createdAt: number;
}

const QUEUE_KEY = 'recult:intake-queue:v1';

export function readIntakeQueue(): QueuedIntake[] {
  try {
    const raw = window.localStorage.getItem(QUEUE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as unknown;
    if (!Array.isArray(parsed)) return [];
    return parsed.filter(
      (row): row is QueuedIntake =>
        Boolean(row) &&
        typeof (row as QueuedIntake).code === 'string' &&
        typeof (row as QueuedIntake).id === 'string' &&
        Boolean((row as QueuedIntake).draft),
    );
  } catch {
    return [];
  }
}

export function writeIntakeQueue(queue: QueuedIntake[]): void {
  try {
    if (queue.length === 0) window.localStorage.removeItem(QUEUE_KEY);
    else window.localStorage.setItem(QUEUE_KEY, JSON.stringify(queue));
  } catch {
    // Storage blocked: nothing else to do.
  }
}

export function hasQueuedIntake(): boolean {
  return readIntakeQueue().length > 0;
}
