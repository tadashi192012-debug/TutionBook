import { useState } from 'react';
import { useLocation } from 'react-router-dom';
import { ChevronLeft, ChevronRight, Menu } from 'lucide-react';
import clsx from 'clsx';
import { useApp } from '../../state/AppContext';
import { addMonths, monthLabel } from '../../lib/date';
import { usePwaInstall } from '../../hooks/usePwaInstall';
import { asset } from '../../lib/assets';

export function Topbar({
  onOpenNav,
  menuHiddenOnDesktop = false,
}: {
  onOpenNav: () => void;
  menuHiddenOnDesktop?: boolean;
}) {
  const { month, setMonth, setChartHidden } = useApp();
  const location = useLocation();
  const isHome = location.pathname === '/app';
  const [monthDir, setMonthDir] = useState<'prev' | 'next'>('next');
  const monthName = monthLabel(month).split(' ')[0];
  const year = month.slice(0, 4);
  const { standalone, installing } = usePwaInstall();

  // The top bar is a thick pane of glass: the canopy shows through it, but
  // blurred hard and lit along the top edge, so it reads as a bar again.
  return (
    <header className="glass-bar sticky top-0 z-20 border-b pt-[env(safe-area-inset-top)] print:hidden">
      <div className="mx-auto flex h-15 w-full max-w-[1500px] min-w-0 items-center gap-0 px-3 pb-1 pt-2 sm:px-5">
        <button
          type="button"
          data-tour="menu"
          onClick={() => {
            // Opening the menu is one of the two ways back to the chart.
            setChartHidden(false);
            onOpenNav();
          }}
          className={clsx(
            'tap shrink-0 rounded-xl p-2 text-ink hover:bg-neutral-100',
            menuHiddenOnDesktop && 'md:hidden',
          )}
          aria-label="Open menu"
        >
          <Menu className="size-5" aria-hidden />
        </button>

        <div className="ml-auto flex min-w-0 items-center gap-1.5 sm:gap-2 relative min-w-[120px]">
          <div className={clsx('glass flex items-center gap-1 rounded-full border border-line p-1 shadow-[0_0_0_1px_rgba(0,0,0,0.05),0_1px_3px_rgba(0,0,0,0.1),0_6px_16px_-8px_rgba(0,0,0,0.2)] sm:gap-1.5 sm:p-1.5 transition-opacity duration-[320ms] ease-out', isHome ? 'opacity-100' : 'pointer-events-none opacity-0')}>
            <button
              type="button"
              onClick={() => {
                setChartHidden(false);
                setMonthDir('prev');
                setMonth(addMonths(month, -1));
              }}
              className="tap grid size-7 shrink-0 place-items-center rounded-full border border-line bg-surface-2 text-ink-soft hover:border-brand/60 hover:bg-neutral-100 hover:text-brand active:scale-90 sm:size-8 md:size-9 lg:size-10"
              aria-label="Previous month"
            >
              <ChevronLeft
                className="size-[15px] transition-transform duration-200 group-hover:-translate-x-0.5 sm:size-[17px] md:size-[18px]"
                aria-hidden
              />
            </button>

            <label
              onClick={() => setChartHidden(false)}
              className="relative flex min-w-[58px] cursor-pointer items-center justify-center overflow-hidden rounded-full px-1 sm:min-w-[76px] sm:px-2 md:min-w-[92px] lg:min-w-[104px]"
              title={monthLabel(month)}
            >
              <span className="sr-only">Working month</span>
              <span
                key={month}
                className={clsx(
                  'inline-flex items-baseline gap-1 whitespace-nowrap px-0.5 text-[12px] font-bold text-ink sm:px-1 sm:text-[13.5px] md:text-[15px] lg:text-[16px]',
                  monthDir === 'next' ? 'month-slide-next' : 'month-slide-prev',
                )}
              >
                {monthName}
                <span className="num hidden text-[11.5px] font-semibold text-muted sm:inline">{year}</span>
              </span>
              <input
                type="month"
                value={month}
                max="2100-12"
                onFocus={() => setChartHidden(false)}
                onChange={(event) => {
                  if (event.target.value) {
                    setMonthDir(event.target.value > month ? 'next' : 'prev');
                    setMonth(event.target.value);
                  }
                }}
                className="absolute inset-0 h-full w-full cursor-pointer opacity-0"
                aria-label="Working month"
              />
            </label>

            <button
              type="button"
              onClick={() => {
                setChartHidden(false);
                setMonthDir('next');
                setMonth(addMonths(month, 1));
              }}
              className="tap grid size-7 shrink-0 place-items-center rounded-full border border-line bg-surface-2 text-ink-soft hover:border-brand/60 hover:bg-neutral-100 hover:text-brand active:scale-90 sm:size-8 md:size-9 lg:size-10"
              aria-label="Next month"
            >
              <ChevronRight
                className="size-[15px] transition-transform duration-200 group-hover:translate-x-0.5 sm:size-[17px] md:size-[18px]"
                aria-hidden
              />
            </button>
          </div>
          <img
            src={asset('/logo-topbar.webp')}
            alt="TuitionMark"
            className={clsx(
              'absolute right-0 h-8 w-auto max-w-[186px] shrink-0 object-contain transition-opacity duration-[320ms] ease-out sm:h-9 sm:max-w-[210px]',
              isHome ? 'pointer-events-none opacity-0' : 'opacity-100',
            )}
          />
        </div>
      </div>

      {!standalone && installing ? (
        <div
          className="fixed inset-0 z-[80] flex items-center justify-center bg-white/85"
          role="status"
          aria-live="polite"
        >
          <div className="flex flex-col items-center gap-3 rounded-2xl border border-line bg-white px-8 py-6 shadow-[0_20px_60px_-20px_rgba(0,0,0,0.35)]">
            <span
              className="size-9 animate-spin rounded-full border-[3px] border-brand/20 border-t-brand"
              aria-hidden
            />
            <p className="text-[13px] font-semibold text-ink">Installing…</p>
          </div>
        </div>
      ) : null}
    </header>
  );
}
