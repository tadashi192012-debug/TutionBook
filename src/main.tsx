import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { BrowserRouter } from 'react-router-dom';
import App from './App';
import { AppProvider } from './state/AppContext';
import { hasQueuedIntake } from './lib/intakeQueue';
import './index.css';
import './ui.css';

// Register the service worker right away, so the app is ready offline as early
// as possible. A new worker takes over without a reload.
if ('serviceWorker' in navigator) {
  // Reload once when a new worker takes control, so the new build shows.
  const hadController = Boolean(navigator.serviceWorker.controller);
  let reloaded = false;
  navigator.serviceWorker.addEventListener('controllerchange', () => {
    if (!hadController || reloaded) return;
    reloaded = true;
    window.location.reload();
  });
  navigator.serviceWorker
    .register('/sw.js', { updateViaCache: 'none' })
    .then((registration) => {
      const checkUpdate = () => {
        if (document.visibilityState === 'visible') {
          void registration.update().catch(() => {});
        }
      };
      document.addEventListener('visibilitychange', checkUpdate);
      window.addEventListener('focus', checkUpdate);
    })
    .catch(() => {});
}

// Student registrations saved while offline leave the device as soon as the
// connection comes back. Firebase loads only when something is waiting.
const sendQueuedIntake = () => {
  if (!hasQueuedIntake()) return;
  void import('./lib/intake')
    .then((module) => module.flushIntakeQueue())
    .catch(() => {});
};
window.addEventListener('online', sendQueuedIntake);
if (navigator.onLine) sendQueuedIntake();

/**
 * Download the pages that were not opened yet while the device is idle. Every
 * page chunk and picture is then in the cache, so the whole app runs offline
 * after the first visit, and page changes are instant.
 */
function prefetchPages() {
  if (!navigator.onLine) return;
  const loaders: Array<() => Promise<unknown>> = [
    () => import('./pages/Dashboard'),
    () => import('./pages/Fees'),
    () => import('./pages/Classes'),
    () => import('./pages/ClassFees'),
    () => import('./pages/StudentSheets'),
    () => import('./pages/Exams'),
    () => import('./pages/ExamFolder'),
    () => import('./pages/ExamForm'),
    () => import('./pages/ExamMarks'),
    () => import('./pages/ExamResults'),
    () => import('./pages/TuitionProfile'),
    () => import('./pages/Reports'),
    () => import('./pages/ImportExport'),
    () => import('./pages/Settings'),
    () => import('./pages/Install'),
    () => import('./components/install/InstallGuide'),
    () => import('./pages/AddStudents'),
    () => import('./pages/StudentLink'),
  ];
  void (async () => {
    for (const load of loaders) {
      if (!navigator.onLine) return;
      try {
        await load();
      } catch {
        // A failed prefetch is harmless: the page loads again when opened.
      }
      await new Promise((resolve) => window.setTimeout(resolve, 120));
    }
  })();
}

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <BrowserRouter>
      <AppProvider>
        <App />
      </AppProvider>
    </BrowserRouter>
  </StrictMode>,
);

const idle = (window as Window & { requestIdleCallback?: (cb: () => void, opts?: { timeout: number }) => number })
  .requestIdleCallback;
if (typeof idle === 'function') {
  idle(prefetchPages, { timeout: 3000 });
} else {
  window.setTimeout(prefetchPages, 1200);
}
