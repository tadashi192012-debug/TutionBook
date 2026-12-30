import { Component, lazy, Suspense, useEffect, useState, type ReactNode } from 'react';
import { Navigate, Route, Routes, useLocation } from 'react-router-dom';
import { AlertTriangle } from 'lucide-react';
import { Splash, SPLASH_MS } from './components/entry/Splash';
import Entry from './components/entry/Entry';
import { usePwaInstall } from './hooks/usePwaInstall';
import { resolveSession } from './lib/session';
import { isPortalCode } from './lib/linkCode';

/** The app shell and everything inside it need the local database, so they
 * load as their own chunk. The landing page never downloads that code. */
const AppShell = lazy(() => import('./components/layout/AppShell'));
const Install = lazy(() => import('./pages/Install'));
const InstallGuide = lazy(() =>
  import('./components/install/InstallGuide').then((module) => ({ default: module.InstallGuide })),
);
/** The student link page needs Firebase, so it loads only when opened. */
const StudentLink = lazy(() => import('./pages/StudentLink'));

/** Pages of the app itself. A five-character link code must never shadow one. */
const APP_SEGMENTS = new Set([
  'app',
  'fees',
  'classes',
  'class-fees',
  'student-sheets',
  'exams',
  'tuition-profile',
  'backup',
  'reports',
  'import-export',
  'settings',
  'add-students',
]);

/**
 * "…/Sug03" is a student's registration link; everything else one segment long
 * is an app page. Both share the root, so the shape of the word decides — read
 * from the path before routing, so the app shell keeps its own plain routes.
 */
function RootRoutes() {
  const { pathname } = useLocation();
  const segments = pathname.split('/').filter(Boolean);
  let code = '';
  if (segments.length === 1) {
    try {
      code = decodeURIComponent(segments[0]).toLowerCase();
    } catch {
      code = segments[0].toLowerCase();
    }
  }
  if (code && isPortalCode(code) && !APP_SEGMENTS.has(code)) {
    return (
      <Suspense fallback={<div className="min-h-screen bg-canvas" />}>
        <StudentLink code={code} />
      </Suspense>
    );
  }
  return (
    <Suspense fallback={<Splash />}>
      <AppShell />
    </Suspense>
  );
}

const CHUNK_ERROR = /Failed to fetch dynamically imported module|Importing a module script failed|ChunkLoadError|Loading chunk/i;

class ErrorBoundary extends Component<{ children: ReactNode }, { error: Error | null }> {
  state = { error: null as Error | null };

  static getDerivedStateFromError(error: Error) {
    return { error };
  }

  render() {
    if (this.state.error) {
      const chunkFailed = CHUNK_ERROR.test(this.state.error.message || '');
      if (chunkFailed) {
        return (
          <div className="flex min-h-screen items-center justify-center bg-canvas p-6">
            <div className="glass-strong w-full max-w-md rounded-2xl border border-line bg-surface/80 p-6 text-center card-shadow">
              <div className="mx-auto mb-4 flex size-14 items-center justify-center rounded-full bg-brand/10 text-brand">
                <AlertTriangle className="size-6" aria-hidden />
              </div>
              <h1 className="text-lg font-bold text-ink">Check your internet connection</h1>
              <p className="mt-2 text-sm leading-relaxed text-muted">
                A new version of the app is ready, or the connection dropped. Your saved records stay on
                this device. Tap Reload to open the app again.
              </p>
              <button
                type="button"
                onClick={() => window.location.reload()}
                className="tap mt-5 h-11 w-full rounded-full border border-brand/40 bg-brand px-4 text-sm font-semibold text-[#04231b] hover:bg-brand-dark"
              >
                Reload
              </button>
            </div>
          </div>
        );
      }
      return (
        <div className="flex min-h-screen items-center justify-center bg-canvas p-6">
          <div className="glass-strong w-full max-w-md rounded-2xl border border-line bg-surface/80 p-6 card-shadow">
            <div className="flex items-center gap-2 text-danger">
              <AlertTriangle className="size-5" aria-hidden />
              <h1 className="text-base font-semibold">Something went wrong</h1>
            </div>
            <p className="mt-2 text-sm leading-relaxed text-muted">
              The screen failed to render. Your saved records are untouched and still stored in this
              browser. Reload to continue — if the problem repeats, export a backup from Backup.
            </p>
            <pre className="mt-3 max-h-32 overflow-auto rounded-lg bg-neutral-50 p-2 text-[11px] text-neutral-600">
              {this.state.error.message}
            </pre>
            <button
              type="button"
              onClick={() => window.location.reload()}
              className="tap mt-4 h-10 rounded-full border border-brand/40 bg-brand px-4 text-sm font-semibold text-[#04231b] hover:bg-brand-dark"
            >
              Reload the app
            </button>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}

/** Load the install guide only after the first click, then keep it for animations. */
function InstallGuideHost() {
  const { guideOpen } = usePwaInstall();
  const [mounted, setMounted] = useState(guideOpen);

  useEffect(() => {
    if (guideOpen) setMounted(true);
  }, [guideOpen]);

  if (!mounted) return null;
  return (
    <Suspense fallback={null}>
      <InstallGuide />
    </Suspense>
  );
}

function RootGate() {
  const { standalone } = usePwaInstall();
  // The installed app never shows the landing page: it opens the river welcome
  // page, or the dashboard when the teacher is already signed in.
  if (standalone) return <Entry />;
  return <BrowserGate />;
}

/**
 * The main link in a browser: the loading screen first, then the dashboard if
 * the teacher is already signed in, or the landing page for everyone else.
 * The logo leaves as soon as the answer is ready; SPLASH_MS is the longest it
 * can stay if the check ever hangs.
 */
function BrowserGate() {
  const [known, setKnown] = useState(false);
  const [checkDone, setCheckDone] = useState(false);
  const [splashDone, setSplashDone] = useState(false);

  useEffect(() => {
    const timer = window.setTimeout(() => setSplashDone(true), SPLASH_MS);
    return () => window.clearTimeout(timer);
  }, []);

  useEffect(() => {
    let active = true;
    void resolveSession().then((signedIn) => {
      if (!active) return;
      setKnown(signedIn);
      setCheckDone(true);
    });
    return () => {
      active = false;
    };
  }, []);

  if (!checkDone && !splashDone) return <Splash />;
  if (known) return <Navigate to="/app" replace />;
  return (
    <Suspense fallback={<div className="min-h-screen bg-canvas" />}>
      <Install />
    </Suspense>
  );
}

export default function App() {
  return (
    <ErrorBoundary>
      <Suspense fallback={<Splash />}>
        <Routes>
          {/* Browser visitors see the install landing page; the PWA opens the app. */}
          <Route path="/" element={<RootGate />} />
          <Route path="/login" element={<Entry />} />
          <Route path="/pwahome" element={<Entry />} />
          {/* The old marketing page still exists, just no longer at the root. */}
          <Route path="/about" element={<Install />} />
          <Route path="/install" element={<Install />} />
          <Route path="/download" element={<Install />} />
          <Route path="*" element={<RootRoutes />} />
        </Routes>
        <InstallGuideHost />
      </Suspense>
    </ErrorBoundary>
  );
}
