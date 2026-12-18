import { initializeApp, type FirebaseApp, type FirebaseOptions } from 'firebase/app';
import { getAuth, type Auth } from 'firebase/auth';

/**
 * Firebase — accounts only.
 *
 * Records still live in this browser's IndexedDB. Firebase is used for the
 * teacher's sign-in (email + password), nothing else: no Firestore, so no
 * student data ever leaves the device.
 *
 * The values come from build-time env (.env, gitignored). A Firebase web
 * config is a public client identifier — it is shipped in the bundle anyway —
 * so it is safe to build into the app.
 */
const env = import.meta.env;

const config: FirebaseOptions = {
  apiKey: env.VITE_FIREBASE_API_KEY,
  authDomain: env.VITE_FIREBASE_AUTH_DOMAIN,
  projectId: env.VITE_FIREBASE_PROJECT_ID,
  storageBucket: env.VITE_FIREBASE_STORAGE_BUCKET,
  messagingSenderId: env.VITE_FIREBASE_MESSAGING_SENDER_ID,
  appId: env.VITE_FIREBASE_APP_ID,
  measurementId: env.VITE_FIREBASE_MEASUREMENT_ID,
};

/** False only if the build was made without the Firebase env values. */
export const firebaseReady = Boolean(config.apiKey && config.authDomain && config.appId);

export const firebaseApp: FirebaseApp | null = firebaseReady ? initializeApp(config) : null;

export const auth: Auth | null = firebaseApp ? getAuth(firebaseApp) : null;
