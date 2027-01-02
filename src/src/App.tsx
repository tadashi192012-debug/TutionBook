import { Component, lazy, Suspense, useEffect, useState, type ReactNode } from 'react';
import { Navigate, Route, Routes, useLocation } from 'react-router-dom';
import { AlertTriangle } from 'lucide-react';
import { NavDock, NavDrawer } from './components/layout/Sidebar';
import { Topbar } from './components/layout/Topbar';
import { InlineNotice } from './components/layout/InlineNotice';
import { useApp } from './state/AppContext';
import { ensureGradeClasses, ensureInvoicesForMonth } from './lib/repo';
import { ensureExamDefaults } from './lib/examRepo';
import { useSetupOpen } from './lib/setupMode';
import { currentMonth } from './lib/date';
const Dashboard = lazy(() => import('./pages/Dashboard'));
const Fees = lazy(() => import('./pages/Fees'));
const Classes = lazy(() => import('./pages/Classes'));
const Reports = lazy(() => import('./pages/Reports'));
const ImportExport = lazy(() => import('./pages/ImportExport'));
const ClassFees = lazy(() => import('./pages/ClassFees'));
const StudentSheets = lazy(() => import('./pages/StudentSheets'));
const Exams = lazy(() => import('./pages/Exams'));
const ExamFolder = lazy(() => import('./pages/ExamFolder'));
const ExamForm = lazy(() => import('./pages/ExamForm'));
const ExamMarks = lazy(() => import('./pages/ExamMarks'));
const ExamResults = lazy(() => import('./pages/ExamResults'));
const TuitionProfile = lazy(() => import('./pages/TuitionProfile'));
const SettingsPage = lazy(() => import('./pages/Settings'));
const Install = lazy(() => import('./pages/Install'));
const InstallGuide = lazy(() =>
  import('./components/install/InstallGuide').then((module) => ({ default: module.InstallGuide })),
);
import Entry, { dismissBootSplash, splashRemaining } from './components/entry/Entry';
import { usePwaInstall } from './hooks/usePwaInstall';
import { resolveSession } from './lib/session';
import { isPortalCode } from './lib/linkCode';
import { readAccount } from './lib/account';
import { homeFor } from './lib/admin';
const Admin = lazy(() => import('./pages/Admin'));

/** Both new pages need Firestore, so they load only when opened. */
const AddStudents = lazy(() => import('./pages/AddStudents'));
const StudentLink = lazy(() => import('./pages/StudentLink'));

function PageSkeleton() {
  return <div className="h-64 animate-pulse rounded-xl border border-line bg-surface" />;
}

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
  'admin',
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
  return <AppShell />;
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

function AppShell() {
  const [navOpen, setNavOpen] = useState(false);
  const { month, setChartHidden } = useApp();
  const location = useLocation();

  /** The book setup takes the top bar: no menu, no month calendar there. */
  const setupOpen = useSetupOpen();

  // Idempotent monthly fee generation: safe to run on every load.
  useEffect(() => {
    const run = async () => {
      try {
        await ensureGradeClasses();
        // Creates the four default exam folders once; never duplicates them.
        await ensureExamDefaults();
        const months = month === currentMonth() ? [month] : [month, currentMonth()];
        for (const target of months) {
          await ensureInvoicesForMonth(target);
        }
      } catch {
        // Storage problems are surfaced by the provider banner.
      }
    };
    void run();
  }, [month]);

  useEffect(() => {
    // Keep the teacher's last-seen time fresh for the owner dashboard.
    void import('./lib/teachers')
      .then((mod) => mod.touchTeacher())
      .catch(() => {});
  }, []);

  useEffect(() => {
    // Jump straight to the top on a page change: the smooth page scroll would
    // crawl the whole list back up before the new page is readable.
    window.scrollTo({ top: 0, left: 0, behavior: 'instant' });
  }, [location.pathname]);

  // On the home screen a right swipe anywhere opens the menu.
  useEffect(() => {
    if (setupOpen || location.pathname !== '/app' || navOpen) return;
    let startX = 0;
    let startY = 0;
    let tracking = false;
    const onStart = (event: TouchEvent) => {
      if (event.touches.length !== 1) {
        tracking = false;
        return;
      }
      const target = event.target as Element | null;
      if (target && typeof target.closest === 'function' && target.closest('[data-drawer], [role="dialog"]')) {
        tracking = false;
        return;
      }
      const touch = event.touches[0];
      tracking = true;
      startX = touch.clientX;
      startY = touch.clientY;
    };
    const onEnd = (event: TouchEvent) => {
      if (!tracking) return;
      tracking = false;
      const touch = event.changedTouches[0];
      if (!touch) return;
      const dx = touch.clientX - startX;
      const dy = touch.clientY - startY;
      if (dx > 60 && dx > Math.abs(dy) * 1.5) {
        setChartHidden(false);
        setNavOpen(true);
      }
    };
    const onCancel = () => {
      tracking = false;
    };
    window.addEventListener('touchstart', onStart, { passive: true });
    window.addEventListener('touchend', onEnd, { passive: true });
    window.addEventListener('touchcancel', onCancel, { passive: true });
    return () => {
      window.removeEventListener('touchstart', onStart);
      window.removeEventListener('touchend', onEnd);
      window.removeEventListener('touchcancel', onCancel);
    };
  }, [setupOpen, location.pathname, navOpen, setChartHidden]);

  return (
    <div className="min-h-full">
      <NavDrawer open={navOpen} onClose={() => setNavOpen(false)} />
      <NavDock />
      <InlineNotice />
      <div className="md:pl-[272px]">
        {setupOpen ? null : (
          <Topbar onOpenNav={() => setNavOpen(true)} menuHiddenOnDesktop />
        )}
        <main className="mx-auto w-full max-w-[1180px] px-3 pb-[max(48px,env(safe-area-inset-bottom))] pt-3 sm:px-5 sm:pt-4 md:px-8 print:max-w-none print:p-0">
          <div key={location.pathname} className="page-in">
            <Suspense fallback={<PageSkeleton />}>
            <Routes>
              <Route path="/app" element={<Dashboard />} />
              <Route
                path="/add-students"
                element={
                  <Suspense fallback={<PageSkeleton />}>
                    <AddStudents />
                  </Suspense>
                }
              />
              <Route path="/fees" element={<Fees />} />
              <Route path="/classes" element={<Classes />} />
              <Route path="/class-fees" element={<ClassFees />} />
              <Route path="/student-sheets" element={<StudentSheets />} />
              <Route path="/exams" element={<Exams />} />
              <Route path="/exams/folder/:folderId" element={<ExamFolder />} />
              <Route path="/exams/new" element={<ExamForm />} />
              <Route path="/exams/:examId/edit" element={<ExamForm />} />
              <Route path="/exams/:examId/marks" element={<ExamMarks />} />
              <Route path="/exams/:examId/results" element={<ExamResults />} />
              <Route path="/tuition-profile" element={<TuitionProfile />} />
              <Route path="/reports" element={<Reports />} />
              <Route path="/backup" element={<ImportExport />} />
              <Route path="/import-export" element={<ImportExport />} />
              <Route path="/settings" element={<SettingsPage />} />
              <Route path="*" element={<Navigate to="/app" replace />} />
            </Routes>
            </Suspense>
          </div>
        </main>
      </div>
    </div>
  );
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
 */
function BrowserGate() {
  const [known, setKnown] = useState(false);
  const [home, setHome] = useState('/app');
  const [checkDone, setCheckDone] = useState(false);
  const [splashDone, setSplashDone] = useState(false);

  useEffect(() => {
    const timer = window.setTimeout(() => setSplashDone(true), splashRemaining());
    return () => window.clearTimeout(timer);
  }, []);

  useEffect(() => {
    let active = true;
    void resolveSession().then((signedIn) => {
      if (!active) return;
      setKnown(signedIn);
      if (signedIn) setHome(homeFor(readAccount()?.email));
      setCheckDone(true);
    });
    return () => {
      active = false;
    };
  }, []);

  const ready = splashDone && checkDone;
  useEffect(() => {
    if (ready) dismissBootSplash();
  }, [ready]);
  // The loading screen from index.html shows once; this screen stays empty
  // behind it until the one second and the sign-in check are both done.
  if (!ready) return <div className="min-h-screen bg-[#f3fbf7]" aria-hidden />;
  if (known) return <Navigate to={home} replace />;
  return (
    <Suspense fallback={<div className="min-h-screen bg-canvas" />}>
      <Install />
    </Suspense>
  );
}

export default function App() {
  // The loading screen in index.html shows once per page load. The routes that
  // start with it (/, /login, /pwahome) remove it when their checks finish;
  // every other route removes it as soon as the app shell is ready.
  useEffect(() => {
    const path = window.location.pathname;
    if (path !== '/' && path !== '/login' && path !== '/pwahome') {
      dismissBootSplash();
    }
  }, []);

  return (
    <ErrorBoundary>
      <Suspense fallback={<div className="min-h-screen bg-canvas" />}>
      <Routes>
        {/* Browser visitors see the install landing page; the PWA opens the app. */}
        <Route path="/" element={<RootGate />} />
        <Route path="/login" element={<Entry />} />
        <Route path="/pwahome" element={<Entry />} />
        {/* The old marketing page still exists, just no longer at the root. */}
        <Route path="/about" element={<Install />} />
        <Route path="/install" element={<Install />} />
        <Route path="/download" element={<Install />} />
        {/* Owner analytics dashboard: only the owner email opens it. */}
        <Route
          path="/admin"
          element={
            <Suspense fallback={<div className="min-h-screen bg-canvas" />}>
              <Admin />
            </Suspense>
          }
        />
        <Route path="*" element={<RootRoutes />} />
      </Routes>
      <InstallGuideHost />
      </Suspense>
    </ErrorBoundary>
  );
}
