import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { BrowserRouter } from 'react-router-dom';
import App from './App';
import { AppProvider } from './state/AppContext';
import { hasAccount } from './lib/account';
import { trackVisit } from './lib/track';
import './index.css';
import './ui.css';

// The home screen is what almost every visitor opens next. Start loading it
// now, so the one-second loading screen hides its download completely.
if (typeof window !== 'undefined') {
  const path = window.location.pathname;
  if (hasAccount() || path === '/pwahome' || path === '/login') {
    void import('./pages/Dashboard').catch(() => {});
  }
}

// Count this website visit (never inside the installed app). It starts after
// the page is usable, so the first screen never waits for it.
if (typeof window !== 'undefined') {
  const startTracking = () => window.setTimeout(() => trackVisit(), 0);
  if (document.readyState === 'complete') startTracking();
  else window.addEventListener('load', startTracking, { once: true });
}

if ('serviceWorker' in navigator) {
  if (import.meta.env.PROD) {
    // Register after the page is usable. The browser itself checks for a fresh
    // sw.js on each visit, and a new worker takes over quietly. The page is
    // never reloaded when a worker takes control: that made every first visit
    // and every update load the whole app twice.
    window.addEventListener('load', () => {
      navigator.serviceWorker
        .register('/sw.js')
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
    });
  } else {
    // Development: a worker left on this address would serve old files.
    // Remove it so every reload gets the current code at full speed.
    void navigator.serviceWorker
      .getRegistrations()
      .then((registrations) => Promise.all(registrations.map((entry) => entry.unregister())))
      .catch(() => {});
  }
}

// Recover once from a failed lazy chunk load (e.g. after a deploy) by reloading.
if (typeof window !== 'undefined') {
  let reloaded = false;
  const recover = () => {
    if (reloaded) return;
    // Only reload once per session to avoid an infinite loop.
    try {
      if (sessionStorage.getItem('tb:chunk-reload') === '1') return;
      sessionStorage.setItem('tb:chunk-reload', '1');
    } catch {
      // ignore storage errors
    }
    reloaded = true;
    window.location.reload();
  };
  window.addEventListener('error', (event) => {
    const message = String(event?.message || '');
    if (
      message.includes('Failed to fetch dynamically imported module') ||
      message.includes('Importing a module script failed') ||
      message.includes('ChunkLoadError')
    ) {
      recover();
    }
  });
  window.addEventListener('unhandledrejection', (event) => {
    const reason = String(event?.reason?.message || event?.reason || '');
    if (
      reason.includes('Failed to fetch dynamically imported module') ||
      reason.includes('Importing a module script failed') ||
      reason.includes('ChunkLoadError')
    ) {
      recover();
    }
  });
  // Clear the reload flag once the app has loaded successfully.
  window.addEventListener('load', () => {
    try {
      sessionStorage.removeItem('tb:chunk-reload');
    } catch {
      // ignore
    }
  });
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
