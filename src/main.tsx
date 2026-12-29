import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { BrowserRouter } from 'react-router-dom';
import App from './App';
import { AppProvider } from './state/AppContext';
import './index.css';
import './ui.css';

if ('serviceWorker' in navigator) {
  // Register as early as possible so the app shell is cached for offline use.
  navigator.serviceWorker.register('/sw.js').then((registration) => {
    const checkUpdate = () => {
      if (document.visibilityState === 'visible') {
        void registration.update().catch(() => {});
      }
    };
    document.addEventListener('visibilitychange', checkUpdate);
    window.addEventListener('focus', checkUpdate);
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
