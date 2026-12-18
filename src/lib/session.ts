import { onAuthStateChanged } from 'firebase/auth';
import { auth } from './firebase';
import { hasAccount } from './account';

/**
 * How long the splash waits for Firebase to answer before assuming nobody is
 * signed in. A cold network must never hold the logo on screen.
 */
const CHECK_MS = 2200;

/**
 * True when the teacher is already known on this device: either Firebase still
 * holds a session, or setup was finished here before and the local note is
 * still there. Records never depend on this answer — they stay in IndexedDB.
 */
export function resolveSession(): Promise<boolean> {
  // A finished setup is enough on its own; no need to wait for the network.
  if (hasAccount()) return Promise.resolve(true);
  const instance = auth;
  if (!instance) return Promise.resolve(false);

  return new Promise((resolve) => {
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

    try {
      unsubscribe = onAuthStateChanged(
        instance,
        (user) => finish(Boolean(user)),
        () => finish(false),
      );
    } catch {
      finish(false);
    }
  });
}
