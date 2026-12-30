import { initializeApp, type FirebaseApp, type FirebaseOptions } from 'firebase/app';
import { getAuth, type Auth } from 'firebase/auth';

/**
 * Firebase — accounts and the student link.
 *
 * Records still live in this browser's IndexedDB. Firebase is used for the
 * teacher's sign-in (email + password / Google) and for the shared student
 * link (Firestore `portals` and `submissions`). No student records are kept
 * on the server: a registration is copied into this browser and deleted.
 *
 * A Firebase web config is a public client identifier — it is shipped in the
 * bundle anyway. Build-time env values (.env) override these defaults.
 */
const env = import.meta.env;

const config: FirebaseOptions = {
  apiKey: env.VITE_FIREBASE_API_KEY || 'AIzaSyD_nPwXSFxOy-lai_M0u9N4BKI1n59knc0',
  authDomain: env.VITE_FIREBASE_AUTH_DOMAIN || 'tutu-2a34b.firebaseapp.com',
  projectId: env.VITE_FIREBASE_PROJECT_ID || 'tutu-2a34b',
  storageBucket: env.VITE_FIREBASE_STORAGE_BUCKET || 'tutu-2a34b.firebasestorage.app',
  messagingSenderId: env.VITE_FIREBASE_MESSAGING_SENDER_ID || '321177808113',
  appId: env.VITE_FIREBASE_APP_ID || '1:321177808113:web:c9efa07c9f91a4146c0d50',
  measurementId: env.VITE_FIREBASE_MEASUREMENT_ID || undefined,
  // Realtime Database — only the SMS automation queue and device status.
  // Records still live in this browser's IndexedDB.
  databaseURL:
    env.VITE_FIREBASE_DATABASE_URL || 'https://tutu-2a34b-default-rtdb.firebaseio.com',
};

/** False only if the build was made without the Firebase values. */
export const firebaseReady = Boolean(config.apiKey && config.authDomain && config.appId);

export const firebaseApp: FirebaseApp | null = firebaseReady ? initializeApp(config) : null;

export const auth: Auth | null = firebaseApp ? getAuth(firebaseApp) : null;
