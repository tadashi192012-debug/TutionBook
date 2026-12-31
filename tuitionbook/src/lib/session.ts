import { hasAccount } from './account';

let cachedSession: Promise<boolean> | null = null;

/**
 * True when the teacher is already known on this device. Setup saves a local
 * note when sign-in finishes, so this answer needs no network and no Firebase
 * code on the first open. Records stay in IndexedDB either way.
 */
export function resolveSession(): Promise<boolean> {
  if (!cachedSession) cachedSession = Promise.resolve(hasAccount());
  return cachedSession;
}
