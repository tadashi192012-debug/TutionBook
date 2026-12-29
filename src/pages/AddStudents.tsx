import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useLiveQuery } from 'dexie-react-hooks';
import { Check, Copy as CopyIcon, Link2, Plus, UserRoundPlus } from 'lucide-react';
import { Button } from '../components/ui/Button';
import { AccountSetup } from '../components/onboarding/AccountSetup';
import { Card } from '../components/ui/Card';
import { StudentFormModal } from '../components/students/StudentFormModal';
import { useApp } from '../state/AppContext';
import { db } from '../lib/db';
import { explainCloudError } from '../lib/firestore';
import { ensurePortal, linkFor, readLocalPortal, type Portal } from '../lib/portal';
import { pullIntake } from '../lib/intake';
import { buildPortalClasses, planSchedule, readTeachingPlan, type TeachingPlan } from '../lib/teaching';
import type { Student } from '../lib/types';

/**
 * Shows the whole registration link without an ellipsis. A long link wraps to a
 * second line and the font shrinks until it fits, so no part of it is hidden.
 */
function AutoFitLink({ value }: { value: string }) {
  const wrapRef = useRef<HTMLDivElement>(null);
  const textRef = useRef<HTMLParagraphElement>(null);
  const [fontSize, setFontSize] = useState(14.5);

  useLayoutEffect(() => {
    const fit = () => {
      const el = textRef.current;
      if (!el) return;
      let size = 14.5;
      el.style.fontSize = `${size}px`;
      const twoLines = () => {
        const of = el.ownerDocument.defaultView;
        const line = of ? parseFloat(of.getComputedStyle(el).lineHeight) : size * 1.35;
        return (Number.isFinite(line) && line > 0 ? line : size * 1.35) * 2 + 1;
      };
      while (size > 8 && el.scrollHeight > twoLines()) {
        size -= 0.25;
        el.style.fontSize = `${size}px`;
      }
      setFontSize(size);
    };
    fit();
    const wrap = wrapRef.current;
    if (!wrap || typeof ResizeObserver === 'undefined') return;
    const observer = new ResizeObserver(fit);
    observer.observe(wrap);
    return () => observer.disconnect();
  }, [value]);

  return (
    <div
      ref={wrapRef}
      className="flex min-h-[56px] w-full select-all items-center rounded-xl border border-brand/25 bg-surface px-4 py-2.5 shadow-[inset_0_1px_2px_rgba(0,0,0,0.04)]"
    >
      <p
        ref={textRef}
        aria-label="Student registration link"
        className="w-full break-all font-mono font-medium leading-[1.35] tracking-tight text-ink"
        style={{ fontSize: `${fontSize}px` }}
      >
        {value}
      </p>
    </div>
  );
}

/**
 * Add students: one link the tutor shares, plus the full form for adding a
 * student by hand. Registrations wait in Firestore only until this page picks
 * them up — they are copied into this browser and deleted from the server.
 */
export default function AddStudents() {
  const { settings } = useApp();
  const navigate = useNavigate();
  const [plan, setPlan] = useState<TeachingPlan | null>(() => readTeachingPlan());
  const [portal, setPortal] = useState<Portal | null>(() => readLocalPortal());
  const [problem, setProblem] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const [formOpen, setFormOpen] = useState(false);

  const data = useLiveQuery(async () => {
    const [students, classes, batches] = await Promise.all([
      db.students.toArray(),
      db.classes.toArray(),
      db.batches.toArray(),
    ]);
    return { students, classes, batches };
  }, []);

  const link = portal ? linkFor(portal.code) : '';

  /* One code for this tutor, remembered in this browser and mirrored to
     Firestore with the classes and timing, so a student's form can offer real
     class and batch choices. */
  useEffect(() => {
    let active = true;
    const run = async () => {
      const classes = await buildPortalClasses(plan);
      return ensurePortal({
        coaching: settings?.instituteName?.trim() || '',
        teacher: settings?.tutorName?.trim() || '',
        phone: settings?.phone?.trim() || '',
        fromClass: plan?.fromClass ?? '',
        toClass: plan?.toClass ?? '',
        timing: plan ? planSchedule(plan) : '',
        classes,
      });
    };
    // The code is created even before the tuition's name is filled in, so the
    // link on this page is never a dead end; the names update it later.
    run()
      .then((next) => {
        if (!active) return;
        setPortal(next);
        setProblem(null);
      })
      .catch((error: unknown) => {
        if (!active) return;
        // The code still exists locally, so the link can be shared — only the
        // server copy is missing.
        const fallback = readLocalPortal();
        if (fallback) setPortal(fallback);
        setProblem(explainCloudError(error));
      });
    return () => {
      active = false;
    };
  }, [plan, settings?.instituteName, settings?.tutorName, settings?.phone]);

  /* Registrations are collected quietly in the background — there is nothing
     for the tutor to press. */
  const refresh = useCallback(async () => {
    const code = readLocalPortal()?.code;
    if (!code) return;
    // Offline: new registrations wait on the server (or on the student's
    // phone) and are picked up as soon as the connection comes back.
    if (typeof navigator !== 'undefined' && navigator.onLine === false) {
      setProblem(null);
      return;
    }
    try {
      await pullIntake(code);
      setProblem(null);
    } catch (error) {
      if (typeof navigator !== 'undefined' && navigator.onLine === false) {
        setProblem(null);
        return;
      }
      setProblem(explainCloudError(error));
    }
  }, []);

  useEffect(() => {
    if (!portal) return;
    void refresh();
    const timer = window.setInterval(() => void refresh(), 20000);
    const online = () => void refresh();
    window.addEventListener('online', online);
    return () => {
      window.clearInterval(timer);
      window.removeEventListener('online', online);
    };
  }, [portal, refresh]);

  const copyLink = async () => {
    if (!link) return;
    try {
      if (navigator.clipboard && window.isSecureContext) {
        await navigator.clipboard.writeText(link);
      } else {
        const field = document.createElement('textarea');
        field.value = link;
        field.setAttribute('readonly', '');
        field.style.position = 'fixed';
        field.style.opacity = '0';
        document.body.appendChild(field);
        field.select();
        document.execCommand('copy');
        document.body.removeChild(field);
      }
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2000);
    } catch {
      setProblem('Could not copy. Select the link and copy it by hand.');
    }
  };

  const students = useMemo<Student[]>(() => data?.students ?? [], [data?.students]);

  if (!plan) {
    return (
      <div className="mx-auto w-full max-w-[460px]">
        <AccountSetup
          bookOnly
          onDone={() => {
            setPlan(readTeachingPlan());
            navigate('/add-students', { replace: true });
          }}
          onBack={() => navigate('/app', { replace: true })}
        />
      </div>
    );
  }

  if (!data) {
    return <div className="h-64 animate-pulse rounded-xl border border-line bg-surface" />;
  }

  return (
    <div className="mx-auto w-full max-w-[720px]">
      <div className="space-y-3">
        {/* ---------------------------- the link --------------------------- */}
        <Card className="overflow-hidden border-brand/30">
          <div className="flex items-start gap-3 border-b border-brand/20 bg-brand-soft/70 px-4 py-4 sm:px-5">
            <span className="mt-0.5 grid size-11 shrink-0 place-items-center rounded-full border border-brand/25 bg-surface text-brand shadow-xs">
              <Link2 className="size-5" aria-hidden />
            </span>
            <p className="min-w-0 font-display text-[19px] font-semibold leading-snug tracking-[-0.01em] text-ink sm:text-[21px]">
              Share this link with your students so they can register as well.
            </p>
          </div>

          <div className="px-4 pb-4 pt-3.5 sm:px-5">
            <div className="rounded-2xl border border-brand/30 bg-brand-soft/45 p-3 shadow-[0_1px_3px_rgba(201,100,66,0.12)] sm:p-4">
              <p className="px-1 pb-2 text-[10.5px] font-bold uppercase tracking-[0.14em] text-brand/80">
                Your registration link
              </p>
              <AutoFitLink value={link || 'Creating your link…'} />
              <div className="mt-2.5 flex justify-end">
                <Button
                  variant="primary"
                  className="h-11 shrink-0 rounded-lg px-5 text-[14px] shadow-[0_2px_8px_rgba(201,100,66,0.28)]"
                  onClick={copyLink}
                  disabled={!link}
                >
                  {copied ? (
                    <>
                      <Check className="size-4" aria-hidden /> Copied
                    </>
                  ) : (
                    <>
                      <CopyIcon className="size-4" aria-hidden /> Copy link
                    </>
                  )}
                </Button>
              </div>
            </div>

            {problem ? (
              <p
                role="alert"
                className="mt-2 rounded-lg border border-danger/30 bg-danger-soft px-2.5 py-2 text-[12px] leading-snug text-danger"
              >
                {problem}
              </p>
            ) : null}
          </div>
        </Card>

        {/* -------------------------- manual entry ------------------------- */}
        <Card className="overflow-hidden">
          <button
            type="button"
            onClick={() => setFormOpen(true)}
            className="tap flex w-full items-center justify-between gap-3 px-4 py-3.5 text-left hover:bg-neutral-50/70"
          >
            <span className="flex min-w-0 items-center gap-2.5">
              <span className="grid size-9 shrink-0 place-items-center rounded-full bg-brand-soft text-brand">
                <UserRoundPlus className="size-4" aria-hidden />
              </span>
              <span className="truncate text-[14px] font-semibold text-ink">Add manually</span>
            </span>
            <Plus className="size-4 shrink-0 text-muted" aria-hidden />
          </button>
        </Card>
      </div>

      <StudentFormModal
        open={formOpen}
        onClose={() => setFormOpen(false)}
        classes={data.classes}
        batches={data.batches}
        students={students}
      />
    </div>
  );
}
