import { getFirestore, type Firestore } from 'firebase/firestore';
import { firebaseApp } from './firebase';

/**
 * Firestore — only for the student link.
 *
 * A shared link needs a place to hand a registration from a student's phone to
 * the teacher's browser, and that is the only thing this database holds.
 * Student records themselves stay in IndexedDB: a registration is copied out
 * of Firestore into this browser and then deleted from Firestore for good.
 */
export const firestore: Firestore | null = firebaseApp ? getFirestore(firebaseApp) : null;

export const cloudReady = firestore !== null;

/** Turn a Firestore failure into one sentence a teacher can act on. */
export function explainCloudError(error: unknown): string {
  const code = (error as { code?: string } | null)?.code ?? '';
  if (code === 'unavailable' || code === 'deadline-exceeded') {
    return 'No internet right now. The link keeps working — check again once you are online.';
  }
  if (code === 'permission-denied') {
    return 'The link service is refusing this request. Check the Firestore rules in the Firebase console.';
  }
  if (code === 'failed-precondition' || code === 'not-found') {
    return 'Firestore is not switched on for this project yet. In the Firebase console open Firestore Database and create the database, then try again.';
  }
  return 'The link service could not be reached. Check your internet and try again.';
}
