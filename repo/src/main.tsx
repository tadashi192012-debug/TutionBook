import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { BrowserRouter } from 'react-router-dom';
import App from './App';
import { AppProvider } from './state/AppContext';
import './index.css';
import './ui.css';

if ('serviceWorker' in navigator) {
  // Register as early as possible so the app shell is cached for offline use.
  let refreshing = false;
  navigator.serviceWorker.addEventListener('controllerchange', () => {
    if (refreshing) return;
    refreshing = true;
    window.location.reload();
  });
  const register = () => {
    navigator.serviceWorker.register('/sw.js').then((registration) => {
      const checkUpdate = () => {
        if (document.visibilityState === 'visible') {
          void registration.update().catch(() => {});
        }
      };
      document.addEventListener('visibilitychange', checkUpdate);
      window.addEventListener('focus', checkUpdate);
      // Check for updates on load and periodically, so new code is picked up fast.
      void registration.update().catch(() => {});
      window.setInterval(() => {
        if (document.visibilityState === 'visible') void registration.update().catch(() => {});
      }, 30 * 60 * 1000);
    }).catch(() => {});
  };
  // Save the offline copy after the first screen is ready, so the download
  // never slows down the opening of the page.
  if (document.readyState === 'complete') register();
  else window.addEventListener('load', register, { once: true });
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