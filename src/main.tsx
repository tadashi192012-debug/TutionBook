import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { BrowserRouter } from 'react-router-dom';
import App from './App';
import { AppProvider } from './state/AppContext';
import { startShareTracking } from './lib/shareTrack';
import './index.css';
import './ui.css';

if ('serviceWorker' in navigator) {
  window.addEventListener('load', () => {
    navigator.serviceWorker
      .register('/sw.js')
      .then((registration) => {
        // Check for a fresh service worker when the app comes back into view.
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
}

// Count visits that arrive from a shared install link (?r=code).
startShareTracking();

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <BrowserRouter>
      <AppProvider>
        <App />
      </AppProvider>
    </BrowserRouter>
  </StrictMode>,
);
