import { lazy, Suspense, useEffect, useState } from 'react';
import { Navigate, Route, Routes, useLocation } from 'react-router-dom';
import { NavDock, NavDrawer } from './Sidebar';
import { Topbar } from './Topbar';
import { InlineNotice } from './InlineNotice';
import { useApp } from '../../state/AppContext';
import { ensureGradeClasses, ensureInvoicesForMonth } from '../../lib/repo';
import { ensureExamDefaults } from '../../lib/examRepo';
import { useSetupOpen } from '../../lib/setupMode';
import { currentMonth } from '../../lib/date';
// The home page is always the first screen, so it loads with the shell.
import Dashboard from '../../pages/Dashboard';

const Fees = lazy(() => import('../../pages/Fees'));
const Classes = lazy(() => import('../../pages/Classes'));
const Reports = lazy(() => import('../../pages/Reports'));
const ImportExport = lazy(() => import('../../pages/ImportExport'));
const ClassFees = lazy(() => import('../../pages/ClassFees'));
const StudentSheets = lazy(() => import('../../pages/StudentSheets'));
const Exams = lazy(() => import('../../pages/Exams'));
const ExamFolder = lazy(() => import('../../pages/ExamFolder'));
const ExamForm = lazy(() => import('../../pages/ExamForm'));
const ExamMarks = lazy(() => import('../../pages/ExamMarks'));
const ExamResults = lazy(() => import('../../pages/ExamResults'));
const TuitionProfile = lazy(() => import('../../pages/TuitionProfile'));
const SettingsPage = lazy(() => import('../../pages/Settings'));
const AddStudents = lazy(() => import('../../pages/AddStudents'));

function PageSkeleton() {
  return <div className="h-64 animate-pulse rounded-xl border border-line bg-surface" />;
}

export default function AppShell() {
  const [navOpen, setNavOpen] = useState(false);
  const { month } = useApp();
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
    // Jump straight to the top on a page change: the smooth page scroll would
    // crawl the whole list back up before the new page is readable.
    window.scrollTo({ top: 0, left: 0, behavior: 'instant' });
  }, [location.pathname]);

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
