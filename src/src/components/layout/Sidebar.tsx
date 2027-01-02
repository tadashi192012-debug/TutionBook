import { useEffect, useState } from 'react';
import { Link, NavLink } from 'react-router-dom';
import { Check, ClipboardList, DatabaseBackup, Download, Home, Plus, X } from 'lucide-react';
import clsx from 'clsx';
import { NAV_ITEMS } from './nav';
import { AddClassModal, BatchModal } from '../classes/QuickAddModals';
import { requestInstall, usePwaInstall } from '../../hooks/usePwaInstall';
import { asset } from '../../lib/assets';
import { trackInstallClick } from '../../lib/track';

/**
 * Fallback only: the panel normally leaves on its own `animationend` (300ms).
 * The timer is deliberately longer so a slow device never cuts the slide off.
 */
const CLOSE_MS = 520;

export function BrandMark({ className = 'h-8' }: { className?: string }) {
  return (
    <div className="flex min-w-0 items-center gap-2.5">
      <img
        src={asset('/logo-topbar.webp')}
        alt="TuitionMark"
        className={`${className} w-auto shrink-0 object-contain`}
      />
    </div>
  );
}

function NavList({ onNavigate }: { onNavigate?: () => void }) {
  return (
    <nav className="flex-1 space-y-1 overflow-y-auto px-3 py-4" aria-label="Main">
      {NAV_ITEMS.map((item) =>
        item.box ? (
          <NavLink
            key={item.to}
            to={item.to}
            onClick={onNavigate}
            title={item.description}
            className={({ isActive }) =>
              clsx(
                'group flex items-start gap-2.5 rounded-2xl border p-3 transition-colors',
                isActive
                  ? 'border-brand/45 bg-brand-soft text-brand shadow-[inset_0_1px_0_rgba(255,255,255,0.6)]'
                  : 'border-line bg-surface/80 text-ink-soft hover:border-brand/40 hover:text-ink',
              )
            }
          >
            {({ isActive }) => (
              <>
                <span
                  className={clsx(
                    'mt-0.5 grid size-9 shrink-0 place-items-center rounded-full border',
                    isActive
                      ? 'border-brand/40 bg-surface text-brand'
                      : 'border-line bg-surface-2 text-ink-soft group-hover:text-brand',
                  )}
                >
                  <item.icon className="size-4" aria-hidden />
                </span>
                <span className="min-w-0">
                  <span className="block whitespace-nowrap text-[13.5px] font-semibold leading-snug">{item.label}</span>
                  <span className="mt-0.5 block text-[11px] leading-snug text-muted">
                    {item.description}
                  </span>
                </span>
              </>
            )}
          </NavLink>
        ) : (
          <NavLink
            key={item.to}
            to={item.to}
            end={item.to === '/app'}
            onClick={onNavigate}
            title={item.description}
            className={({ isActive }) =>
              clsx(
                'group relative flex items-center gap-2.5 rounded-xl px-3 py-3 text-[13.5px] font-medium',
                isActive
                  ? 'bg-brand-soft text-brand shadow-[inset_0_0_0_1px_rgba(140,233,168,0.22)]'
                  : 'text-ink-soft hover:bg-neutral-50 hover:text-ink',
              )
            }
          >
            {({ isActive }) => (
              <>
                <span
                  className={clsx(
                    'absolute left-0 top-1/2 h-5 w-[3px] -translate-y-1/2 rounded-r-full bg-brand shadow-[0_0_10px_1px_rgba(140,233,168,0.7)] transition-[opacity,transform] duration-300',
                    isActive ? 'scale-y-100 opacity-100' : 'scale-y-50 opacity-0',
                  )}
                  aria-hidden
                />
                <item.icon
                  className={clsx(
                    'size-4 shrink-0 transition-transform duration-300 group-hover:scale-110',
                    isActive ? 'text-brand' : 'text-neutral-400 group-hover:text-ink-soft',
                  )}
                  aria-hidden
                />
                <span className="min-w-0 whitespace-nowrap leading-snug">{item.label}</span>
              </>
            )}
          </NavLink>
        ),
      )}
    </nav>
  );
}

type SidebarContentProps = {
  onNavigate?: () => void;
  onDismiss?: () => void;
  dismissLabel?: string;
  /** Docked rail: matches the site's top bar height. */
  docked?: boolean;
};

/** The menu itself, shared by the mobile drawer and the docked desktop rail. */
function SidebarContent({
  onNavigate,
  onDismiss,
  dismissLabel = 'Close navigation',
  docked = false,
}: SidebarContentProps) {
  const [addClassOpen, setAddClassOpen] = useState(false);
  const [addBatchOpen, setAddBatchOpen] = useState(false);
  const { installed, standalone, installing } = usePwaInstall();

  return (
    <>
      <div className="flex h-full min-h-0 flex-col">
        <div
          className={clsx(
            'flex shrink-0 items-center justify-between gap-2 border-b border-line px-4',
            docked ? 'h-[61px]' : 'h-14',
          )}
        >
          <BrandMark />
          <div className="ml-auto flex items-center gap-1.5">
            {onDismiss ? (
              <button
                type="button"
                onClick={onDismiss}
                className="tap rounded-lg p-1.5 text-muted hover:rotate-90 hover:bg-neutral-100 hover:text-ink"
                aria-label={dismissLabel}
                title={dismissLabel}
              >
                <X className="size-4.5" aria-hidden />
              </button>
            ) : null}
          </div>
        </div>

        <div className="shrink-0 space-y-1.5 px-3 pt-4">
          <Link
            to="/app"
            data-tour="home"
            onClick={onNavigate}
            className={clsx(
              'tap flex h-11 w-full items-center justify-center gap-2 rounded-full border border-brand/30 bg-brand px-3 text-[13.5px] font-semibold text-[#04231b]',
              'shadow-[inset_0_1px_0_rgba(255,255,255,0.5),0_12px_26px_-16px_rgba(16,191,160,0.85)] hover:bg-brand-dark',
            )}
          >
            <Home className="size-4" aria-hidden />
            Home
          </Link>
          <Link
            to="/exams"
            onClick={onNavigate}
            className={clsx(
              'tap flex h-11 w-full items-center justify-center gap-2 rounded-full border border-brand/30 bg-brand px-3 text-[13.5px] font-semibold text-[#04231b]',
              'shadow-[inset_0_1px_0_rgba(255,255,255,0.5),0_12px_26px_-16px_rgba(16,191,160,0.85)] hover:bg-brand-dark',
            )}
          >
            <ClipboardList className="size-4" aria-hidden />
            Exam marks
          </Link>
          <Link
            to="/add-students"
            data-tour="add"
            onClick={onNavigate}
            className={clsx(
              'tap flex h-11 w-full items-center justify-center gap-2 rounded-full border border-brand/30 bg-brand px-3 text-[13.5px] font-semibold text-[#04231b]',
              'shadow-[inset_0_1px_0_rgba(255,255,255,0.5),0_12px_26px_-16px_rgba(16,191,160,0.85)] hover:bg-brand-dark',
            )}
          >
            <Plus className="size-4" aria-hidden />
            Add student
          </Link>
          <div className="grid grid-cols-2 gap-1.5">
            <button
              type="button"
              onClick={() => setAddClassOpen(true)}
              className="tap flex h-11 w-full items-center justify-center gap-2 rounded-full border border-line bg-white px-3 text-[13.5px] font-semibold text-ink-soft hover:border-brand/40 hover:bg-neutral-50 hover:text-brand"
            >
              <Plus className="size-4" aria-hidden />
              Add class
            </button>
            <button
              type="button"
              onClick={() => setAddBatchOpen(true)}
              className="tap flex h-11 w-full items-center justify-center gap-2 rounded-full border border-line bg-white px-3 text-[13.5px] font-semibold text-ink-soft hover:border-brand/40 hover:bg-neutral-50 hover:text-brand"
            >
              <Plus className="size-4" aria-hidden />
              Add batch
            </button>
          </div>
        </div>

        <NavList onNavigate={onNavigate} />

        <div className="shrink-0 space-y-2.5 border-t border-line px-3 pt-3 pb-[max(12px,env(safe-area-inset-bottom))]">
          {/* Website only: the install button, its animation, and the
              "installed" note. Inside the installed window none of it shows. */}
          {!standalone && installing ? (
            <div
              role="status"
              aria-live="polite"
              className="flex h-10 w-full items-center justify-center gap-2 rounded-full border border-brand/30 bg-brand-soft px-3 text-[13px] font-semibold text-brand"
            >
              <span
                className="size-3.5 animate-spin rounded-full border-2 border-brand/25 border-t-brand"
                aria-hidden
              />
              Installing…
            </div>
          ) : !standalone && installed ? (
            <div
              role="status"
              className="flex h-10 w-full items-center justify-center gap-2 rounded-full border border-success/35 bg-success-soft px-3 text-[13px] font-semibold text-success"
            >
              <Check className="size-4" aria-hidden />
              App installed
            </div>
          ) : !standalone ? (
            <button
              type="button"
              onClick={() => {
                trackInstallClick('sidebar');
                void requestInstall();
              }}
              className="tap flex h-10 w-full items-center justify-center gap-2 rounded-full border border-brand/30 bg-brand px-3 text-[13px] font-semibold text-[#04231b] shadow-[0_8px_20px_-12px_rgba(16,191,160,0.6)] hover:bg-brand-dark"
              aria-label="Install app"
              title="Install app"
            >
              <Download className="size-4" aria-hidden />
              Download app
            </button>
          ) : null}
          <NavLink
            to="/backup"
            onClick={onNavigate}
            title="Backup, import and restore your data"
            className={({ isActive }) =>
              clsx(
                'group relative flex items-center gap-2.5 rounded-xl px-3 py-3 text-[13.5px] font-medium',
                isActive
                  ? 'bg-brand-soft text-brand shadow-[inset_0_0_0_1px_rgba(140,233,168,0.22)]'
                  : 'text-ink-soft hover:bg-neutral-50 hover:text-ink',
              )
            }
          >
            {({ isActive }) => (
              <>
                <span
                  className={clsx(
                    'absolute left-0 top-1/2 h-5 w-[3px] -translate-y-1/2 rounded-r-full bg-brand shadow-[0_0_10px_1px_rgba(140,233,168,0.7)] transition-[opacity,transform] duration-300',
                    isActive ? 'scale-y-100 opacity-100' : 'scale-y-50 opacity-0',
                  )}
                  aria-hidden
                />
                <DatabaseBackup
                  className={clsx(
                    'size-4 shrink-0 transition-transform duration-300 group-hover:scale-110',
                    isActive ? 'text-brand' : 'text-neutral-400 group-hover:text-ink-soft',
                  )}
                  aria-hidden
                />
                <span className="min-w-0 whitespace-nowrap leading-snug">Backup &amp; import your datas</span>
              </>
            )}
          </NavLink>
        </div>
      </div>

      <AddClassModal open={addClassOpen} onClose={() => setAddClassOpen(false)} />
      <BatchModal open={addBatchOpen} onClose={() => setAddBatchOpen(false)} />
    </>
  );
}

export function NavDrawer({ open, onClose }: { open: boolean; onClose: () => void }) {
  // `mounted` keeps the panel in the DOM while it slides out; `closing` switches
  // it to the exit animation, which always runs to the end.
  const [mounted, setMounted] = useState(open);
  const [closing, setClosing] = useState(false);

  useEffect(() => {
    if (open) {
      setMounted(true);
      setClosing(false);
      return;
    }
    if (!mounted) return;
    setClosing(true);
    const timer = window.setTimeout(() => {
      setMounted(false);
      setClosing(false);
    }, CLOSE_MS);
    return () => window.clearTimeout(timer);
  }, [open, mounted]);

  useEffect(() => {
    if (!mounted) return;
    const previous = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.body.style.overflow = previous;
    };
  }, [mounted]);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose();
    };
    document.addEventListener('keydown', onKeyDown);
    return () => document.removeEventListener('keydown', onKeyDown);
  }, [open, onClose]);

  if (!mounted) return null;

  return (
    <div
      data-drawer
      className={clsx('fixed inset-0 z-50', closing ? 'pointer-events-none' : 'pointer-events-auto')}
      aria-hidden={closing}
    >
      <div
        className={clsx(
          // No backdrop blur here: the dim layer fades while the panel slides,
          // and blurring the moving page behind it drops frames on a phone.
          'absolute inset-0 bg-[#06201a]/45',
          closing ? 'drawer-overlay-out' : 'drawer-overlay-in',
        )}
        onClick={onClose}
        aria-hidden
      />
      <aside
        className={clsx(
          'glass-strong absolute inset-y-0 left-0 flex h-full w-[280px] max-w-[80vw] flex-col border-r border-line bg-surface/85 pt-[env(safe-area-inset-top)]',
          'shadow-[0_32px_90px_-40px_rgba(9,61,45,0.5)] will-change-transform',
          closing ? 'drawer-panel-out' : 'drawer-panel-in',
        )}
        role="dialog"
        aria-modal="true"
        aria-label="Navigation"
        onAnimationEnd={(event) => {
          if (event.target !== event.currentTarget || !closing) return;
          setMounted(false);
          setClosing(false);
        }}
      >
        <span
          className="pointer-events-none absolute inset-y-0 right-0 w-px bg-[linear-gradient(180deg,transparent,rgba(140,233,168,0.4),transparent)]"
          aria-hidden
        />
        <SidebarContent onNavigate={onClose} onDismiss={onClose} dismissLabel="Close navigation" />
      </aside>
    </div>
  );
}

/**
 * Desktop rail: always docked beside the content on wide screens. It cannot be
 * closed there — the drawer is only for small screens.
 */
export function NavDock() {
  return (
    <aside
      data-tour="nav"
      className="glass fixed inset-y-0 left-0 z-30 hidden w-[272px] flex-col border-r border-line bg-white/70 shadow-[14px_0_34px_-30px_rgba(9,61,45,0.4)] md:flex print:hidden"
      aria-label="Navigation"
    >
      <SidebarContent docked />
    </aside>
  );
}
