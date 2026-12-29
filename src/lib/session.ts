import { hasAccount } from './account';

/**
 * How long the splash waits for Firebase to answer before assuming nobody is
 * signed in. A cold network must never hold the logo on screen.
 */
const CHECK_MS = 1400;

let cachedSession: Promise<boolean> | null = null;

/**
 * True when the teacher is already known on this device: either Firebase still
 * holds a session, or setup was finished here before and the local note is
 * still there. Records never depend on this answer — they stay in IndexedDB.
 */
export function resolveSession(): Promise<boolean> {
  if (cachedSession) return cachedSession;
  // A finished setup is enough on its own; no need to wait for the network.
  if (hasAccount()) {
    cachedSession = Promise.resolve(true);
    return cachedSession;
  }
  // Offline with no saved session: there is nothing to ask the network.
  if (typeof navigator !== 'undefined' && navigator.onLine === false) {
    cachedSession = Promise.resolve(false);
    return cachedSession;
  }

  // Firebase loads only when it is really needed, so the first screen never
  // waits for the Firebase SDK to download.
  cachedSession = new Promise((resolve) => {
    let settled = false;
    let unsubscribe: (() => void) | null = null;

    const finish = (value: boolean) => {
      if (settled) return;
      settled = true;
      window.clearTimeout(timer);
      unsubscribe?.();
      resolve(value);
    };

    const timer = window.setTimeout(() => finish(false), CHECK_MS);

    void Promise.all([import('firebase/auth'), import('./firebase')])
      .then(([{ onAuthStateChanged }, { auth }]) => {
        if (settled) return;
        if (!auth) {
          finish(false);
          return;
        }
        try {
          unsubscribe = onAuthStateChanged(
            auth,
            (user) => finish(Boolean(user)),
            () => finish(false),
          );
        } catch {
          finish(false);
        }
      })
      .catch(() => finish(false));
  });
  return cachedSession;
}
