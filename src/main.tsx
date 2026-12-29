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
