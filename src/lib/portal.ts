import { doc, getDoc, setDoc } from 'firebase/firestore';
import { firestore, cloudReady } from './firestore';
import { CODE_LENGTH, isPortalCode } from './linkCode';

/**
 * The teacher's own link code — five characters after the site address
 * (…/Sug03). It is the only thing a student needs to type, so it stays short,
 * lowercase-safe and free of characters that look alike (0/o, 1/l/i).
 *
 * The same record also carries what the tutor teaches: their phone, the class
 * range, the teaching time, and the classes with their batches. That is what
 * lets the student form offer real class and batch choices.
 */
const KEY = 'recult:portal:v1';
const ALPHABET = 'abcdefghjkmnpqrstuvwxyz23456789';

export interface PortalClass {
  name: string;
  batches: string[];
}

export interface Portal {
  code: string;
  coaching: string;
  teacher: string;
  phone: string;
  fromClass: string;
  toClass: string;
  /** e.g. "4:00 PM – 9:00 PM" */
  timing: string;
  classes: PortalClass[];
  createdAt: number;
}

export interface PortalDetails {
  coaching: string;
  teacher: string;
  phone?: string;
  fromClass?: string;
  toClass?: string;
  timing?: string;
  classes?: PortalClass[];
}

export function makeCode(): string {
  const bytes = new Uint8Array(CODE_LENGTH);
  if (typeof crypto !== 'undefined' && 'getRandomValues' in crypto) {
    crypto.getRandomValues(bytes);
  } else {
    for (let index = 0; index < bytes.length; index += 1) {
      bytes[index] = Math.floor(Math.random() * 256);
    }
  }
  let code = '';
  for (const byte of bytes) code += ALPHABET[byte % ALPHABET.length];
  return code;
}

export function linkFor(code: string): string {
  const origin = typeof window === 'undefined' ? '' : window.location.origin;
  return `${origin}/${code}`;
}

function cleanClasses(value: unknown): PortalClass[] {
  if (!Array.isArray(value)) return [];
  const out: PortalClass[] = [];
  for (const item of value) {
    if (!item || typeof item !== 'object') continue;
    const row = item as { name?: unknown; batches?: unknown };
    const name = typeof row.name === 'string' ? row.name.trim() : '';
    if (!name) continue;
    const batches = Array.isArray(row.batches)
      ? row.batches
          .filter((batch): batch is string => typeof batch === 'string' && batch.trim() !== '')
          .map((batch) => batch.trim())
      : [];
    out.push({ name, batches });
  }
  return out;
}

function parsePortal(code: string, data: Partial<Portal> | null): Portal {
  return {
    code: code.toLowerCase(),
    coaching: typeof data?.coaching === 'string' ? data.coaching : '',
    teacher: typeof data?.teacher === 'string' ? data.teacher : '',
    phone: typeof data?.phone === 'string' ? data.phone : '',
    fromClass: typeof data?.fromClass === 'string' ? data.fromClass : '',
    toClass: typeof data?.toClass === 'string' ? data.toClass : '',
    timing: typeof data?.timing === 'string' ? data.timing : '',
    classes: cleanClasses(data?.classes),
    createdAt: typeof data?.createdAt === 'number' ? data.createdAt : 0,
  };
}

export function readLocalPortal(): Portal | null {
  try {
    const raw = window.localStorage.getItem(KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<Portal> | null;
    if (!parsed || typeof parsed.code !== 'string' || !isPortalCode(parsed.code)) return null;
    return parsePortal(parsed.code, parsed);
  } catch {
    return null;
  }
}

function writeLocalPortal(portal: Portal): void {
  try {
    window.localStorage.setItem(KEY, JSON.stringify(portal));
  } catch {
    // A blocked store only means the code is asked for again next visit.
  }
}

/** The portal a student opened before is kept on the device for offline use. */
const STUDENT_KEY = 'recult:student-portal:v1:';

function readCachedPortal(code: string): Portal | null {
  try {
    const raw = window.localStorage.getItem(STUDENT_KEY + code.toLowerCase());
    if (!raw) return null;
    return parsePortal(code, JSON.parse(raw) as Partial<Portal>);
  } catch {
    return null;
  }
}

function writeCachedPortal(portal: Portal): void {
  try {
    window.localStorage.setItem(STUDENT_KEY + portal.code.toLowerCase(), JSON.stringify(portal));
  } catch {
    // A blocked store only means the page needs the internet next time.
  }
}

/**
 * The teaching details students see on the welcome screen and the form.
 * The first answer is saved on the device, so the student form opens and
 * accepts registrations without the internet too.
 */
export async function fetchPortal(code: string): Promise<Portal | null> {
  const cached = readCachedPortal(code);
  if (typeof navigator !== 'undefined' && navigator.onLine === false) return cached;
  if (!firestore || !cloudReady) return cached;
  try {
    const snapshot = await getDoc(doc(firestore, 'portals', code.toLowerCase()));
    if (!snapshot.exists()) return cached;
    const portal = parsePortal(code, snapshot.data() as Partial<Portal>);
    writeCachedPortal(portal);
    return portal;
  } catch (error) {
    if (cached) return cached;
    throw error;
  }
}

/**
 * The code this teacher already has, or a fresh one. The code is remembered in
 * this browser and mirrored to Firestore so the shared link keeps working on
 * every student's phone. The teaching details are mirrored with it.
 */
export async function ensurePortal(details: PortalDetails): Promise<Portal> {
  const existing = readLocalPortal();
  const base: Portal =
    existing ?? {
      code: makeCode(),
      coaching: '',
      teacher: '',
      phone: '',
      fromClass: '',
      toClass: '',
      timing: '',
      classes: [],
      createdAt: Date.now(),
    };
  const portal: Portal = {
    ...base,
    coaching: details.coaching || base.coaching,
    teacher: details.teacher || base.teacher,
    phone: details.phone ?? base.phone,
    fromClass: details.fromClass ?? base.fromClass,
    toClass: details.toClass ?? base.toClass,
    timing: details.timing ?? base.timing,
    classes: details.classes ?? base.classes,
  };
  writeLocalPortal(portal);

  // Offline: the code and details stay on this device and sync on the next
  // visit with the internet.
  if (firestore && (typeof navigator === 'undefined' || navigator.onLine !== false)) {
    await setDoc(
      doc(firestore, 'portals', portal.code),
      {
        code: portal.code,
        coaching: portal.coaching,
        teacher: portal.teacher,
        phone: portal.phone,
        fromClass: portal.fromClass,
        toClass: portal.toClass,
        timing: portal.timing,
        classes: portal.classes,
        createdAt: portal.createdAt,
      },
      { merge: true },
    );
  }
  return portal;
}
