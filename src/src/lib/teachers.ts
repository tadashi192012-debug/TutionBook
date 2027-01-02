/**
 * Teacher details for the owner dashboard, saved in Firestore `teachers/{uid}`.
 *
 * Saves run quietly and never block the app. When the network is down, the
 * latest values wait in this browser and go out on the next connection.
 */
import { readAccount } from './account';
import { isAdminEmail } from './admin';

const PENDING_KEY = 'tb:teachers:pending:v1';

export interface TeacherPatch {
  uid: string;
  email: string;
  name?: string;
  institute?: string;
  phone?: string;
  altPhone?: string;
  classes?: string[];
  classCount?: number;
  source?: string;
  createdAt?: number;
}

function readPending(): Record<string, TeacherPatch> {
  try {
    const raw = window.localStorage.getItem(PENDING_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw) as Record<string, TeacherPatch> | null;
    return parsed && typeof parsed === 'object' ? parsed : {};
  } catch {
    return {};
  }
}

function writePending(pending: Record<string, TeacherPatch>): void {
  try {
    window.localStorage.setItem(PENDING_KEY, JSON.stringify(pending));
  } catch {
    // Blocked storage: the save still tries to send right away.
  }
}

function deviceInfo(): { os: string; browser: string; device: string; lang: string; screen: string } {
  if (typeof navigator === 'undefined') {
    return { os: 'other', browser: 'other', device: 'desktop', lang: '', screen: '' };
  }
  const nav = navigator as Navigator & { userAgentData?: { platform?: string } };
  const ua = nav.userAgent || '';
  const platform = nav.userAgentData?.platform || nav.platform || '';
  const touchPoints = nav.maxTouchPoints || 0;
  const iPhone = /iPhone|iPod/i.test(ua);
  const iPad =
    /iPad/i.test(ua) || ((platform === 'MacIntel' || /Macintosh/i.test(ua)) && touchPoints > 1);
  const isIos = iPhone || iPad;
  const isAndroid = !isIos && /Android/i.test(ua);

  let os = 'other';
  if (iPad) os = 'ipados';
  else if (iPhone) os = 'ios';
  else if (isAndroid) os = 'android';
  else if (/Windows/i.test(ua) || platform === 'Windows') os = 'windows';
  else if (/CrOS/i.test(ua)) os = 'chromeos';
  else if (/Macintosh|Mac OS X/i.test(ua) || platform === 'MacIntel' || platform === 'macOS')
    os = 'macos';
  else if (/Linux/i.test(ua) || platform === 'Linux') os = 'linux';

  let browser = 'other';
  if (isIos) {
    if (/CriOS/i.test(ua)) browser = 'chrome';
    else if (/EdgiOS/i.test(ua)) browser = 'edge';
    else if (/FxiOS/i.test(ua)) browser = 'firefox';
    else if (/OPiOS|OPT\//i.test(ua)) browser = 'opera';
    else if (/Brave/i.test(ua)) browser = 'brave';
    else browser = 'safari';
  } else if (isAndroid) {
    if (/SamsungBrowser/i.test(ua)) browser = 'samsung';
    else if (/EdgA|Edg\//i.test(ua)) browser = 'edge';
    else if (/OPR\//i.test(ua)) browser = 'opera';
    else if (/Brave/i.test(ua)) browser = 'brave';
    else if (/Firefox|FxiOS/i.test(ua)) browser = 'firefox';
    else if (/Chrome|CriOS/i.test(ua)) browser = 'chrome';
  } else {
    if (/Edg\//i.test(ua)) browser = 'edge';
    else if (/OPR\//i.test(ua)) browser = 'opera';
    else if (/Brave/i.test(ua)) browser = 'brave';
    else if (/Firefox\//i.test(ua)) browser = 'firefox';
    else if (/Chrome\/|Chromium\//i.test(ua)) browser = 'chrome';
    else if (/Safari\//i.test(ua) && /Version\//i.test(ua)) browser = 'safari';
  }

  let device = 'desktop';
  if (iPad) device = 'tablet';
  else if (iPhone || (isAndroid && /Mobile/i.test(ua))) device = 'phone';
  else if (isAndroid) device = 'tablet';

  return {
    os,
    browser,
    device,
    lang: navigator.language || '',
    screen:
      typeof window !== 'undefined'
        ? `${window.screen?.width ?? 0}x${window.screen?.height ?? 0}`
        : '',
  };
}

function cleanText(value: string): string {
  return value.replace(/\s+/g, ' ').trim().slice(0, 120);
}

let flushing = false;

export async function flushTeacherQueue(): Promise<void> {
  if (flushing || typeof window === 'undefined') return;
  if (typeof navigator !== 'undefined' && navigator.onLine === false) return;
  flushing = true;
  try {
    if (Object.keys(readPending()).length === 0) return;
    const [{ firestore }, m] = await Promise.all([
      import('./firestore'),
      import('firebase/firestore'),
    ]);
    if (!firestore) return;
    const device = deviceInfo();
    const now = Date.now();

    for (const uid of Object.keys(readPending())) {
      const patch = readPending()[uid];
      if (!patch || !patch.uid || !patch.email) {
        const left = readPending();
        delete left[uid];
        writePending(left);
        continue;
      }
      const data: Record<string, unknown> = {
        uid: patch.uid,
        email: patch.email,
        lastSeen: now,
        os: device.os,
        browser: device.browser,
        device: device.device,
        lang: device.lang,
        screen: device.screen,
      };
      if (patch.name !== undefined) data.name = patch.name;
      if (patch.institute !== undefined) data.institute = patch.institute;
      if (patch.phone !== undefined) data.phone = patch.phone;
      if (patch.altPhone !== undefined) data.altPhone = patch.altPhone;
      if (patch.source !== undefined) data.source = patch.source;
      if (patch.createdAt !== undefined) data.createdAt = patch.createdAt;
      if (Array.isArray(patch.classes)) data.classes = patch.classes.slice(0, 30);
      if (typeof patch.classCount === 'number') data.classCount = patch.classCount;

      try {
        await m.setDoc(m.doc(firestore, 'teachers', uid), data, { merge: true });
        const left = readPending();
        delete left[uid];
        writePending(left);
      } catch (error) {
        const code = (error as { code?: string } | null)?.code ?? '';
        if (
          code === 'permission-denied' ||
          code === 'invalid-argument' ||
          code === 'failed-precondition' ||
          code === 'not-found' ||
          code === 'unauthenticated'
        ) {
          const left = readPending();
          delete left[uid];
          writePending(left);
          continue;
        }
        break; // Network trouble: keep the rest for later.
      }
    }
  } finally {
    flushing = false;
  }
}

/** Queue a teacher's details for the owner dashboard. Never throws, never waits. */
export function saveTeacher(patch: TeacherPatch): void {
  if (typeof window === 'undefined') return;
  const uid = patch.uid?.trim();
  const email = patch.email?.trim().toLowerCase();
  if (!uid || !email) return;
  // The owner account is not a teacher record.
  if (isAdminEmail(email)) return;

  const clean: TeacherPatch = { uid, email };
  if (patch.name !== undefined) clean.name = cleanText(patch.name);
  if (patch.institute !== undefined) clean.institute = cleanText(patch.institute);
  if (patch.phone !== undefined) clean.phone = patch.phone.trim().slice(0, 30);
  if (patch.altPhone !== undefined) clean.altPhone = patch.altPhone.trim().slice(0, 30);
  if (patch.classes !== undefined) {
    clean.classes = patch.classes.map(cleanText).filter(Boolean).slice(0, 30);
  }
  if (patch.classCount !== undefined) {
    clean.classCount = Math.max(0, Math.min(30, Math.round(patch.classCount)));
  }
  if (patch.source !== undefined) clean.source = patch.source.slice(0, 20);
  if (patch.createdAt !== undefined) clean.createdAt = patch.createdAt;

  const pending = readPending();
  pending[uid] = { ...pending[uid], ...clean };
  writePending(pending);
  void flushTeacherQueue();
}

/** Save details for the teacher signed in on this device. */
export function saveCurrentTeacher(patch: Omit<TeacherPatch, 'uid' | 'email'>): void {
  const account = readAccount();
  if (!account?.uid || !account.email) return;
  saveTeacher({ uid: account.uid, email: account.email, ...patch });
}

/** Marks the teacher active on this device (last seen). */
export function touchTeacher(): void {
  const account = readAccount();
  if (!account?.uid || !account.email) return;
  saveTeacher({ uid: account.uid, email: account.email });
}

if (typeof window !== 'undefined') {
  window.addEventListener('online', () => void flushTeacherQueue());
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') void flushTeacherQueue();
  });
}
