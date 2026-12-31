/**
 * The teacher's account, remembered on this device.
 *
 * This is only a local note that setup is done — the real session is kept by
 * the Firebase SDK in this browser's storage. Records are untouched: they stay
 * in IndexedDB whether the session is fresh or not.
 */
const KEY = 'recult:account:v1';

export interface LocalAccount {
  uid: string;
  email: string;
  name: string;
  institute: string;
  createdAt: number;
}

export function readAccount(): LocalAccount | null {
  try {
    const raw = window.localStorage.getItem(KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<LocalAccount> | null;
    if (!parsed || typeof parsed.uid !== 'string' || !parsed.uid) return null;
    return {
      uid: parsed.uid,
      email: typeof parsed.email === 'string' ? parsed.email : '',
      name: typeof parsed.name === 'string' ? parsed.name : '',
      institute: typeof parsed.institute === 'string' ? parsed.institute : '',
      createdAt: typeof parsed.createdAt === 'number' ? parsed.createdAt : 0,
    };
  } catch {
    return null;
  }
}

export function hasAccount(): boolean {
  return readAccount() !== null;
}

/** Forget the local note on sign-out. The records themselves are untouched. */
export function clearAccount(): void {
  try {
    window.localStorage.removeItem(KEY);
  } catch {
    // Nothing to do: setup will simply be asked again next visit.
  }
}

export function saveAccount(account: LocalAccount): void {
  try {
    window.localStorage.setItem(KEY, JSON.stringify(account));
  } catch {
    // Blocked storage only means setup is asked once more next visit.
  }
}
