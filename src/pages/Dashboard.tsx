import {
  useDeferredValue,
  useEffect,
  useMemo,
  useRef,
  useState,
  type PointerEvent as ReactPointerEvent,
  type ReactNode,
} from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import {
  CalendarDays,
  Check,
  ChevronDown,
  ChevronRight,
  Plus,
  RefreshCw,
  Search,
  Users,
  X,
} from 'lucide-react';
import clsx from 'clsx';
import { useNavigate } from 'react-router-dom';
import { IntroTour } from '../components/intro/IntroTour';
import { DonutChart } from '../components/charts/DonutChart';
import { StudentFormModal } from '../components/students/StudentFormModal';
import { StudentDrawer } from '../components/students/StudentDrawer';
import { PaymentModal } from '../components/fees/PaymentModal';
import { EmptyState } from '../components/ui/EmptyState';
import { Button } from '../components/ui/Button';
import { Modal } from '../components/ui/Modal';
import { TextField } from '../components/ui/Field';
import { useApp } from '../state/AppContext';
import { db } from '../lib/db';
import { buildStudentRows, studentSearchText, type StudentRow } from '../lib/selectors';
import { totals } from '../lib/fees';
import { formatMoney, parseMoney } from '../lib/money';
import { monthLabel, MONTH_NAMES } from '../lib/date';
import { clearMonthPayments, recordPayment, setMonthFee } from '../lib/repo';
import type { Student } from '../lib/types';

type StatusTab = 'all' | 'unpaid' | 'paid';
type FilterTone = 'unpaid' | 'paid';

/**
 * A month counts as settled only when something was actually settled: a fee
 * was charged and cleared, or money was recorded. A month with no fee yet is
 * not "paid" — it needs a fee, and the row says so instead of pretending.
 */
const isPaid = (row: StudentRow) => row.status === 'paid' && (row.paid > 0 || row.due > 0);

/** A row that has no fee for the month yet — the toggle asks for it once. */
const needsFee = (row: StudentRow) => !isPaid(row) && row.due <= 0 && row.balance <= 0;

export default function Dashboard() {
  const navigate = useNavigate();
  const { month, setMonth, settings, toast, chartHidden, setChartHidden } = useApp();

  const [search, setSearch] = useState('');
  const searchInput = useRef<HTMLInputElement>(null);
  const skipChartHide = useRef(false);

  // One-time celebration on the home screen after a first-time sign-in: the
  // “You are all set” moment now lives on the dashboard background instead of
  // a separate screen, with no text or box — just the confetti.
  const [celebrate, setCelebrate] = useState(false);
  const [showIntro, setShowIntro] = useState(false);
  useEffect(() => {
    try {
      if (window.localStorage.getItem('recult:celebrate-home') === '1') {
        window.localStorage.removeItem('recult:celebrate-home');
        setCelebrate(true);
        const timer = window.setTimeout(() => setCelebrate(false), 2200);
        return () => window.clearTimeout(timer);
      }
    } catch {
      // Storage may be blocked; the celebration is cosmetic.
    }
    return;
  }, []);

  // Show the intro tour once, 2 seconds after the home screen loads.
  useEffect(() => {
    try {
      if (window.localStorage.getItem('tb:intro-seen') === '1') return;
    } catch {
      // Storage may be blocked; show it anyway.
    }
    const timer = window.setTimeout(() => setShowIntro(true), 2000);
    return () => window.clearTimeout(timer);
  }, []);

  // The chart board opens from the grab line (tap or drag), the menu and the
  // month control. Its height is measured so a drag follows the finger: the
  // board slides down exactly as far as the line was dragged.
  const boardRef = useRef<HTMLDivElement>(null);
  const boardBoxRef = useRef<HTMLDivElement>(null);
  const [boardHeight, setBoardHeight] = useState(0);
  // While the grab line is dragged the box is written straight to the DOM.
  // A React render on every finger move would redraw the whole student list.
  const [dragging, setDragging] = useState(false);
  const dragRef = useRef({ startY: 0, from: 0, moved: false, active: false, progress: 0 });

  const [classFilter, setClassFilter] = useState('');
  const [batchFilter, setBatchFilter] = useState('');
  const [statusTab, setStatusTab] = useState<StatusTab>('all');

  const [addOpen, setAddOpen] = useState(false);
  const [editingStudent, setEditingStudent] = useState<Student | null>(null);
  const [drawerId, setDrawerId] = useState<string | null>(null);
  const [paymentFor, setPaymentFor] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);

  const [feeTarget, setFeeTarget] = useState<{ id: string; name: string } | null>(null);
  const [feeAmount, setFeeAmount] = useState('');
  const [feeBusy, setFeeBusy] = useState(false);

  // Pull-to-refresh: re-reads only the student rows from the device database.
  const [refreshTick, setRefreshTick] = useState(0);
  const [pull, setPull] = useState(0);
  const [refreshing, setRefreshing] = useState(false);
  const pullRef = useRef(0);
  const refreshTimer = useRef<number | null>(null);

  const data = useLiveQuery(async () => {
    const [students, classes, batches, invoices, payments] = await Promise.all([
      db.students.toArray(),
      db.classes.toArray(),
      db.batches.toArray(),
      db.invoices.toArray(),
      db.payments.toArray(),
    ]);
    return { students, classes, batches, invoices, payments };
  }, [refreshTick]);

  /**
   * The app's own pull-to-refresh. The browser's own one is switched off in CSS
   * (overscroll-behavior). Pulling down at the top of the page brings a small
   * brand-coloured refresh button down below the search box; past the
   * threshold it refreshes the student rows only.
   */
  useEffect(() => {
    const MAX = 72;
    const THRESHOLD = 50;
    const RESIST = 0.42;
    let startX = 0;
    let startY = 0;
    let tracking = false;
    let pulling = false;
    let busy = false;

    const onStart = (event: TouchEvent) => {
      if (busy || event.touches.length !== 1) return;
      if (window.scrollY > 0) return;
      const touch = event.touches[0];
      startX = touch.clientX;
      startY = touch.clientY;
      tracking = true;
      pulling = false;
    };

    const onMove = (event: TouchEvent) => {
      if (!tracking) return;
      if (window.scrollY > 0 && !pulling) {
        tracking = false;
        return;
      }
      const touch = event.touches[0];
      const dx = touch.clientX - startX;
      const dy = touch.clientY - startY;
      if (!pulling) {
        if (dy <= 0 || Math.abs(dx) > Math.abs(dy)) {
          tracking = false;
          return;
        }
        pulling = true;
      }
      if (event.cancelable) event.preventDefault();
      const distance = Math.min(MAX, dy * RESIST);
      pullRef.current = distance;
      setPull(distance);
    };

    const onEnd = () => {
      if (!tracking) return;
      tracking = false;
      if (!pulling) return;
      pulling = false;
      if (pullRef.current >= THRESHOLD) {
        busy = true;
        pullRef.current = THRESHOLD;
        setPull(THRESHOLD);
        setRefreshing(true);
        // Re-run the live query: the student rows are read fresh.
        setRefreshTick((tick) => tick + 1);
        refreshTimer.current = window.setTimeout(() => {
          busy = false;
          setRefreshing(false);
          pullRef.current = 0;
          setPull(0);
        }, 650);
      } else {
        pullRef.current = 0;
        setPull(0);
      }
    };

    window.addEventListener('touchstart', onStart, { passive: true });
    window.addEventListener('touchmove', onMove, { passive: false });
    window.addEventListener('touchend', onEnd);
    window.addEventListener('touchcancel', onEnd);
    return () => {
      window.removeEventListener('touchstart', onStart);
      window.removeEventListener('touchmove', onMove);
      window.removeEventListener('touchend', onEnd);
      window.removeEventListener('touchcancel', onEnd);
      if (refreshTimer.current) window.clearTimeout(refreshTimer.current);
    };
  }, []);

  // The board only mounts once the live query has data, so the observer starts
  // after that first payload instead of on an empty skeleton.
  useEffect(() => {
    const node = boardRef.current;
    if (!node) return;
    const measure = () => setBoardHeight(node.getBoundingClientRect().height);
    measure();
    if (typeof ResizeObserver === 'undefined') return;
    const observer = new ResizeObserver(measure);
    observer.observe(node);
    return () => observer.disconnect();
  }, [data]);

  const rows = useMemo(() => {
    if (!data) return [];
    return buildStudentRows({
      ...data,
      month,
      overdueAfterDay: settings?.overdueAfterDay ?? 10,
    });
  }, [data, month, settings?.overdueAfterDay]);

  const activeRows = useMemo(
    () => rows.filter((row) => row.student.status === 'active'),
    [rows],
  );

  const monthTotals = useMemo(() => totals(activeRows), [activeRows]);

  const paidCount = activeRows.filter(isPaid).length;
  const unpaidCount = activeRows.length - paidCount;
  const paidPercent = activeRows.length
    ? Math.round((paidCount / activeRows.length) * 100)
    : 0;

  const batchChoices = useMemo(
    () => (data?.batches ?? []).filter((batch) => !classFilter || batch.classId === classFilter),
    [data?.batches, classFilter],
  );

  // Typing stays instant: the list filters against a lagging copy of the query
  // in a low-priority render, so the input never waits on the rows.
  const deferredSearch = useDeferredValue(search);

  const filtered = useMemo(() => {
    const query = deferredSearch.trim().toLowerCase();
    return rows
      .filter((row) => {
        if (query && !studentSearchText(row).includes(query)) return false;
        if (classFilter && row.student.classId !== classFilter) return false;
        if (batchFilter && row.student.batchId !== batchFilter) return false;
        if (statusTab === 'paid' && !isPaid(row)) return false;
        if (statusTab === 'unpaid' && isPaid(row)) return false;
        return true;
      })
      // Always alphabetical: toggling paid never reorders the list, so a row
      // stays exactly where the tutor tapped it.
      .sort((a, b) => a.student.name.localeCompare(b.student.name));
  }, [rows, deferredSearch, classFilter, batchFilter, statusTab]);

  const studentOptions = useMemo(
    () =>
      activeRows
        .map((row) => ({
          id: row.student.id,
          label: `${row.student.name}${row.className !== '—' ? ` · ${row.className}` : ''}`,
          balance: row.balance,
        }))
        .sort((a, b) => a.label.localeCompare(b.label)),
    [activeRows],
  );

  const classFilterLabel = classFilter
    ? shortLabel(data?.classes.find((row) => row.id === classFilter)?.name ?? 'Class', /^class\s+/i)
    : 'All';
  const batchFilterLabel = batchFilter
    ? compactSlotLabel(
        shortLabel(batchChoices.find((row) => row.id === batchFilter)?.name ?? 'Batch', /^batch\s+/i),
      )
    : 'All';

  /**
   * One tap toggles the month: unpaid becomes paid, paid becomes unpaid again.
   * There is no confirmation step in either direction, and no notice is shown —
   * the row itself is the feedback.
   */
  const togglePaid = async (row: StudentRow) => {
    if (busyId === row.student.id) return;
    if (row.student.status === 'inactive') {
      toast('This student is inactive — no fee is due.', 'info');
      return;
    }
    const paid = isPaid(row);
    // Settle whatever is still owed for the month. When no fee has ever been
    // set, fall back to the student's standing fee or the default fee, and only
    // ask for an amount when none of those exist.
    const amount =
      row.balance > 0
        ? row.balance
        : Math.max(row.due, row.student.monthlyFee, settings?.defaultFee ?? 0);
    if (!paid && amount <= 0) {
      setFeeAmount('');
      setFeeTarget({ id: row.student.id, name: row.student.name });
      return;
    }

    setBusyId(row.student.id);
    try {
      if (paid) {
        await clearMonthPayments(row.student.id, month);
      } else {
        await recordPayment({
          studentId: row.student.id,
          month,
          amount,
          method: 'cash',
        });
      }
    } catch (error) {
      toast(error instanceof Error ? error.message : 'Could not update this month.', 'error');
    } finally {
      setBusyId(null);
    }
  };

  /** Save the fee entered in the prompt, then settle the month with it. */
  const saveFeeAndPay = async () => {
    if (!feeTarget) return;
    const amount = parseMoney(feeAmount);
    if (!Number.isFinite(amount) || amount <= 0) {
      toast('Enter an amount greater than zero.', 'error');
      return;
    }
    setFeeBusy(true);
    try {
      await setMonthFee(feeTarget.id, month, amount);
      await recordPayment({ studentId: feeTarget.id, month, amount, method: 'cash' });
      toast(`${formatMoney(amount)} marked paid for ${feeTarget.name}.`);
      setFeeTarget(null);
      setFeeAmount('');
    } catch (error) {
      toast(error instanceof Error ? error.message : 'Could not save this fee.', 'error');
    } finally {
      setFeeBusy(false);
    }
  };

  const closeIntro = () => {
    try {
      window.localStorage.setItem('tb:intro-seen', '1');
    } catch {
      // Storage may be blocked; ignore.
    }
    setShowIntro(false);
  };

  const reveal = chartHidden ? 0 : 1;

  const startGrab = (event: ReactPointerEvent<HTMLButtonElement>) => {
    event.currentTarget.setPointerCapture(event.pointerId);
    const from = chartHidden ? 0 : 1;
    dragRef.current = {
      startY: event.clientY,
      from,
      moved: false,
      active: true,
      progress: from,
    };
    setDragging(true);
  };

  const moveGrab = (event: ReactPointerEvent<HTMLButtonElement>) => {
    const drag = dragRef.current;
    if (!drag.active) return;
    const delta = event.clientY - drag.startY;
    if (Math.abs(delta) > 6) drag.moved = true;
    // Dragging by one board height (never less than 120px) opens it fully.
    const span = Math.max(120, boardHeight || 180);
    const next = Math.min(1, Math.max(0, drag.from + delta / span));
    drag.progress = next;
    const box = boardBoxRef.current;
    const inner = boardRef.current;
    if (box) box.style.height = `${Math.round(span * next)}px`;
    if (inner) inner.style.opacity = String(next);
  };

  const endGrab = () => {
    const drag = dragRef.current;
    if (!drag.active) return;
    drag.active = false;
    const box = boardBoxRef.current;
    const inner = boardRef.current;
    const span = Math.max(120, boardHeight || 180);
    if (!drag.moved) {
      // A simple tap opens the chart; let the normal transition run.
      if (box) box.style.height = '';
      if (inner) inner.style.opacity = '';
      setDragging(false);
      setChartHidden(false);
      return;
    }
    // Past a third of the way it stays open; otherwise it glides shut.
    const nextHidden = drag.progress < 0.35;
    const finalReveal = nextHidden ? 0 : 1;
    // Put the release frame where the finger let go. On the next frame the
    // inline size is dropped and the CSS transition takes over, so the box
    // settles from the finger to its end without a jump.
    if (box) box.style.height = `${Math.round(span * finalReveal)}px`;
    if (inner) inner.style.opacity = String(finalReveal);
    window.requestAnimationFrame(() => {
      setChartHidden(nextHidden);
      setDragging(false);
      window.requestAnimationFrame(() => {
        if (box) box.style.height = '';
        if (inner) inner.style.opacity = '';
      });
    });
  };

  if (!data) return <HomeSkeleton />;

  return (
    <div className="mx-auto w-full max-w-[460px] md:max-w-none">
      {/* The board folds up to its measured height → 0, so even an empty month
          collapses smoothly into the header. */}
      <div
        ref={boardBoxRef}
        className={clsx(
          '-mx-3 -mt-3 overflow-hidden sm:-mx-5 sm:-mt-4 md:-mx-8',
          chartHidden && 'pointer-events-none',
          !dragging &&
            'transition-[height] duration-[780ms] ease-[cubic-bezier(0.22,1,0.36,1)] motion-reduce:transition-none',
        )}
        style={boardHeight ? { height: `${Math.round(boardHeight * reveal)}px` } : undefined}
        aria-hidden={chartHidden || undefined}
      >
        <div
          ref={boardRef}
          className={clsx(
            !dragging &&
              'transition-opacity duration-[780ms] ease-[cubic-bezier(0.22,1,0.36,1)] motion-reduce:transition-none',
          )}
          style={{ opacity: reveal }}
        >
      <section data-tour="summary" className="relative overflow-hidden">
        <div className="px-6 pb-4 pt-2 sm:px-7 sm:pt-3">
          <DonutChart paidPercent={paidPercent} total={activeRows.length} />
          <div className="mx-auto mt-2 grid w-[84%] max-w-[260px] grid-cols-3 gap-1.5 md:mt-2.5 md:max-w-[360px] md:gap-2.5">
            <MiniStat label="Students" value={String(activeRows.length)} />
            <MiniStat label="Paid" value={String(paidCount)} />
            <MiniStat label="Due" value={formatMoney(monthTotals.outstanding)} />
          </div>
        </div>
      </section>
        </div>
      </div>

      {/* The hairline sits exactly on the seam where the chart ends and the
          student list begins — its rounded top corners let both ends bend
          softly downwards. The shadow falls outside the panel, below the seam,
          so the chart above it stays clean. */}
      <div
        className={clsx(
          'relative z-10 -mx-3 border-t sm:-mx-5 md:-mx-8',
          chartHidden
            ? 'rounded-t-none border-transparent'
            : 'rounded-t-[26px] border-line-strong shadow-[0_-12px_26px_-24px_rgba(9,61,45,0.4)]',
        )}
      >
      {/* Pinned to the header's exact height (60px row + 1px border). The
          padding lives inside the sticky box, so its own glass fill covers the
          whole strip and nothing can scroll through the gap above it. */}
      <div
        className={clsx(
          clsx(
            'px-3 pb-2 pt-3 sm:px-[26px] md:px-8',
            drawerId === null ? 'sticky top-[61px] z-10' : 'relative z-10',
          ),
          // The strip itself is filled, so rows never show through the padding
          // around the pill while the list scrolls under it. A solid fill is
          // used instead of a blur: a blur on a sticky strip stutters on phones.
          'bg-canvas',
          chartHidden ? 'rounded-t-none' : 'rounded-t-[26px]',
        )}
      >
      {chartHidden ? (
        <div className="flex justify-center">
          <button
            type="button"
            aria-label="Drag or tap to show the chart"
            title="Drag or tap to show the chart"
            onPointerDown={startGrab}
            onPointerMove={moveGrab}
            onPointerUp={endGrab}
            onPointerCancel={endGrab}
            className="tap flex h-4 w-28 touch-none items-center justify-center rounded-full"
          >
            <span
              className={clsx(
                'h-1 w-20 rounded-full transition-colors duration-200',
                dragging ? 'bg-brand' : 'bg-brand/40 hover:bg-brand/70',
              )}
              aria-hidden
            />
          </button>
        </div>
      ) : null}
      <div
        data-tour="search"
        className="edge flex h-[56px] min-w-0 items-center gap-1 rounded-full border border-line bg-white pl-2 pr-1 focus-within:border-brand/45 md:h-[60px] md:pl-3.5">
                  <Search className="size-[17px] shrink-0 text-brand/75 md:size-[18px]" aria-hidden />
        <input
          ref={searchInput}
          type="search"
          value={search}
          onChange={(event) => setSearch(event.target.value)}
          placeholder="Search name"
          aria-label="Search students"
          onFocus={() => {
            // The clear button hands focus back without hiding the chart.
            if (skipChartHide.current) {
              skipChartHide.current = false;
              return;
            }
            setChartHidden(true);
          }}
          className="h-full min-w-0 flex-1 bg-transparent pl-1.5 pr-0.5 text-[14.5px] text-ink placeholder:text-muted focus:outline-none [&::-webkit-search-cancel-button]:appearance-none [&::-webkit-search-decoration]:appearance-none md:text-[15px]"
        />
        {search ? (
          <button
            type="button"
            onClick={() => {
              setSearch('');
              const input = searchInput.current;
              if (input && document.activeElement !== input) {
                // Keep the chart in place when clearing the search.
                skipChartHide.current = true;
                input.focus();
              }
            }}
            aria-label="Clear search"
            title="Clear search"
            className="tap -mr-0.5 grid size-8 shrink-0 place-items-center rounded-full text-brand transition-colors duration-200 hover:bg-brand-soft active:bg-brand-soft"
          >
            <X className="size-[15px]" strokeWidth={2.8} aria-hidden />
          </button>
        ) : null}
        <ChipSelect
          value={classFilter}
          onChange={(value) => {
            setClassFilter(value);
            setBatchFilter('');
          }}
          ariaLabel="Class filter"
          prefix="Class"
          display={classFilterLabel}
        >
          <option value="">All</option>
          {(data.classes ?? []).map((row) => (
            <option key={row.id} value={row.id}>
              {row.name}
            </option>
          ))}
        </ChipSelect>
        <ChipSelect
          value={batchFilter}
          onChange={setBatchFilter}
          ariaLabel="Batch filter"
          prefix="Batch"
          display={batchFilterLabel}
          hidePrefix={Boolean(batchFilter)}
          compact={Boolean(batchFilter)}
        >
          <option value="">All</option>
          {batchChoices.map((batch) => (
            <option key={batch.id} value={batch.id}>
              {batch.name}
            </option>
          ))}
        </ChipSelect>
      </div>
      </div>

      {/* Pull-to-refresh indicator: sits just below the search box, in the
          brand colour. It follows the finger, then spins while rows reload. */}
      <div
        className="overflow-hidden"
        style={{
          height: refreshing ? 44 : pull,
          transition: pull > 0 && !refreshing ? 'none' : 'height 280ms cubic-bezier(0.22, 1, 0.36, 1)',
        }}
        aria-hidden={pull === 0 && !refreshing}
      >
        <div className="flex h-11 items-center justify-center">
          <span
            className="grid size-8 place-items-center rounded-full border border-brand/35 bg-brand-soft text-brand shadow-[0_1px_0_rgba(255,255,255,0.7)_inset,0_8px_20px_-12px_rgba(16,191,160,0.9)]"
          >
            <RefreshCw
              className={clsx('size-4', refreshing && 'animate-spin')}
              strokeWidth={2.4}
              style={
                refreshing
                  ? undefined
                  : {
                      transform: `rotate(${Math.round(pull * 5)}deg)`,
                      opacity: Math.min(1, 0.35 + pull / 50),
                    }
              }
              aria-hidden
            />
          </span>
          <span className="sr-only" role="status">
            {refreshing ? 'Refreshing student rows' : 'Pull down to refresh students'}
          </span>
        </div>
      </div>

      <div className="px-3 pb-2 sm:px-[26px] md:px-8">
      <div className="mt-2.5 flex items-center justify-between gap-2 px-0.5">
        <h2 className="shrink-0 whitespace-nowrap font-display text-[17px] font-semibold leading-none tracking-[-0.015em] text-ink md:text-[18px]">
          Students
        </h2>
        <div className="flex shrink-0 items-center gap-1.5">
          <FilterButton
            tone="unpaid"
            active={statusTab === 'unpaid'}
            onClick={() => setStatusTab((current) => (current === 'unpaid' ? 'all' : 'unpaid'))}
          >
            Unpaid
            {unpaidCount > 0 ? <Count value={unpaidCount} /> : null}
          </FilterButton>
          <FilterButton
            tone="paid"
            active={statusTab === 'paid'}
            onClick={() => setStatusTab((current) => (current === 'paid' ? 'all' : 'paid'))}
          >
            Paid
            {paidCount > 0 ? <Count value={paidCount} /> : null}
          </FilterButton>
                      <label
              className="tap glass-tint relative inline-flex h-8 shrink-0 cursor-pointer items-center gap-1 rounded-full border px-2.5 text-[11.5px] font-semibold text-ink-soft hover:border-brand/40 hover:text-ink"
            title={`Change month — ${monthLabel(month)}`}
          >
            <CalendarDays className="size-3.5 shrink-0 text-brand" aria-hidden />
            <span className="whitespace-nowrap">{monthName(month)}</span>
            <input
              type="month"
              value={month}
              max="2100-12"
              onChange={(event) => {
                if (event.target.value) setMonth(event.target.value);
              }}
              className="absolute inset-0 h-full w-full cursor-pointer opacity-0"
              aria-label={`Students month — ${monthLabel(month)}`}
            />
          </label>
        </div>
      </div>

      {rows.length === 0 ? (
        <div data-tour="students" className="glass-tint mt-2 rounded-2xl border border-line card-shadow">
          <EmptyState
            icon={Users}
            title="Add your first student"
            description="A name, class and monthly fee is all it needs. TuitionBook then builds the fee records and payment history automatically — all on this device."
            action={
              <button
                type="button"
                data-tour="add"
                onClick={() => navigate('/add-students')}
                className="tap inline-flex h-9 items-center gap-1.5 rounded-full border border-brand/30 bg-brand px-4 text-[13px] font-semibold text-[#04231b] shadow-[0_12px_24px_-16px_rgba(16,191,160,0.9)] hover:bg-brand-dark"
              >
                <Plus className="size-4" aria-hidden />
                Add Student
              </button>
            }
          />
        </div>
      ) : filtered.length === 0 ? (
        <div className="glass-tint mt-2 rounded-2xl border border-dashed border-line px-4 py-8 text-center fade-in">
          <p className="text-[13px] font-medium text-ink">No students match these filters</p>
          <button
            type="button"
            onClick={() => {
              setSearch('');
              setClassFilter('');
              setBatchFilter('');
              setStatusTab('all');
            }}
            className="tap mt-2 text-[12.5px] font-medium text-brand hover:underline"
          >
            Clear filters
          </button>
        </div>
      ) : (
        <ul data-tour="students" className="stagger mt-2 space-y-2">
          {filtered.map((row) => {
            const paid = isPaid(row);
            // Everything still owed — this month plus earlier ones — belongs on
            // the paid/unpaid button itself, so nothing is hidden or duplicated.
            const dueTotal = Math.round((row.balance + row.previousDue) * 100) / 100;
            const busy = busyId === row.student.id;
            const hasBatch = Boolean(row.student.batchId) && row.batchName !== '—';
            return (
              <li
                key={row.student.id}
                className="edge glass-tint flex min-h-[60px] items-stretch overflow-hidden rounded-2xl border bg-surface/55 shadow-[0_2px_10px_-4px_rgba(9,61,45,0.14)]"
              >
                <button
                  type="button"
                  onClick={() => setDrawerId(row.student.id)}
                  aria-label={`Open ${row.student.name}`}
                  className="group flex min-w-0 flex-1 items-center gap-1.5 py-2 pl-3 pr-2 text-left transition-colors duration-200 hover:bg-neutral-50/70"
                >
                  <span
                    className={clsx(
                      'min-w-0 flex-1 whitespace-nowrap font-semibold leading-tight text-ink',
                      // Up to 16 characters always show in full — the type steps
                      // down instead of cutting the name off behind an ellipsis.
                      row.student.name.length > 14
                        ? 'text-[11px]'
                        : row.student.name.length > 11
                          ? 'text-[12px]'
                          : 'text-[13px]',
                    )}
                  >
                    {row.student.name}
                  </span>
                  <span
                    className="grid size-[24px] shrink-0 place-items-center rounded-full border border-line bg-surface text-muted transition-colors duration-200 group-hover:border-brand/40 group-hover:text-brand"
                    aria-hidden
                  >
                    <ChevronRight className="size-3.5" strokeWidth={2.5} />
                  </span>
                </button>

                <span className="w-px shrink-0 self-stretch bg-line" aria-hidden />

                <div className="flex w-[78px] shrink-0 flex-col justify-center gap-0.5 px-1.5 py-2">
                  <span
                    className={clsx(
                      'whitespace-nowrap font-semibold leading-tight text-ink',
                      // The class is the important part: it grows when there is
                      // no batch line under it to share the space.
                      hasBatch ? 'text-[11px]' : 'text-[12px]',
                    )}
                  >
                    {row.className === '—' ? 'No class' : row.className}
                  </span>
                  {hasBatch ? (
                    <span className="whitespace-nowrap text-[9px] font-medium leading-tight text-muted">
                      {row.batchName}
                    </span>
                  ) : null}
                </div>

                <span className="w-px shrink-0 self-stretch bg-line" aria-hidden />

                <div className="flex w-[88px] shrink-0 flex-col justify-center py-2 pl-1.5 pr-1.5">
                  <button
                    type="button"
                    onClick={() => void togglePaid(row)}
                    disabled={busy}
                    aria-pressed={paid}
                    title={
                      paid
                        ? `Tap to mark ${monthLabel(month)} unpaid`
                        : needsFee(row)
                          ? `Set ${monthLabel(month)} fee and mark it paid`
                          : `Tap to mark ${monthLabel(month)} paid`
                    }
                    className={clsx(
                      'tap flex min-h-8 w-full items-center justify-start gap-1 rounded-lg border px-1.5 py-1 text-left text-[10px] font-semibold',
                      paid
                        ? 'border-success/30 bg-success-soft text-success hover:border-success/55'
                        : // Unpaid, or still owing from an earlier month: the
                          // whole toggle turns soft red so it reads at a glance.
                          'border-danger/35 bg-danger-soft text-danger hover:border-danger/55',
                      busy && 'soft-pulse',
                    )}
                  >
                    <span
                      className={clsx(
                        'flex size-[14px] shrink-0 items-center justify-center rounded-[4px] border transition-[background-color,border-color,color] duration-200',
                        paid
                          ? 'border-success bg-success text-white'
                          : 'border-danger/45 bg-transparent text-transparent',
                      )}
                      aria-hidden
                    >
                      <Check className="size-2.5" strokeWidth={4} />
                    </span>
                    <span className="flex min-w-0 flex-1 flex-col leading-[1.15]">
                      <span className="truncate">
                        {paid ? 'Paid' : needsFee(row) ? 'Set fee' : 'Unpaid'}
                      </span>
                      {dueTotal > 0.5 ? (
                        <span
                          className={clsx(
                            'num truncate text-[9px] font-bold leading-tight',
                            paid ? 'text-danger' : 'opacity-80',
                          )}
                        >
                          {formatMoney(dueTotal)} due
                        </span>
                      ) : null}
                    </span>
                  </button>
                </div>
              </li>
            );
          })}
        </ul>
      )}
      </div>
      </div>

      <Modal
        open={Boolean(feeTarget)}
        onClose={() => setFeeTarget(null)}
        title="Set this month's fee"
        description={
          feeTarget
            ? `${feeTarget.name} has no monthly fee yet. Enter it once — TuitionBook records ${monthLabel(month)} as paid and keeps the fee for the coming months.`
            : undefined
        }
        size="sm"
        footer={
          <>
            <Button onClick={() => setFeeTarget(null)} disabled={feeBusy}>
              Cancel
            </Button>
            <Button
              variant="primary"
              onClick={() => void saveFeeAndPay()}
              disabled={feeBusy || !feeAmount.trim()}
            >
              {feeBusy ? 'Saving…' : 'Mark paid'}
            </Button>
          </>
        }
      >
        <TextField
          label="Monthly fee (৳)"
          inputMode="decimal"
          value={feeAmount}
          placeholder="e.g. 1500"
          onChange={(event) => setFeeAmount(event.target.value)}
          onKeyDown={(event) => {
            if (event.key === 'Enter') void saveFeeAndPay();
          }}
          data-autofocus
        />
      </Modal>

      <StudentFormModal
        open={addOpen}
        onClose={() => setAddOpen(false)}
        student={editingStudent}
        classes={data.classes}
        batches={data.batches}
        students={data.students}
      />

      <StudentDrawer
        studentId={drawerId}
        month={month}
        onClose={() => setDrawerId(null)}
        onEdit={(student) => {
          setEditingStudent(student);
          setAddOpen(true);
        }}
        onRecordPayment={(id) => setPaymentFor(id)}
        onDeleted={() => setDrawerId(null)}
      />

      <PaymentModal
        open={Boolean(paymentFor)}
        onClose={() => setPaymentFor(null)}
        students={studentOptions}
        studentId={paymentFor}
        month={month}
        balanceByStudent={Object.fromEntries(rows.map((row) => [row.student.id, row.balance]))}
      />

      {showIntro ? <IntroTour open={showIntro} onClose={closeIntro} /> : null}

      {celebrate ? (
        <div
          aria-hidden
          className="pointer-events-none fixed inset-0 z-40 overflow-hidden"
        >
          {Array.from({ length: 42 }).map((_, index) => {
            const left = (index * 37 + 13) % 100;
            const delay = (index % 7) * 0.09;
            const duration = 1.6 + (index % 5) * 0.18;
            const size = 6 + (index % 4) * 2;
            const hue = index % 3 === 0 ? '#10bfa0' : index % 3 === 1 ? '#16c8ac' : '#f59e0b';
            return (
              <span
                key={index}
                className="absolute top-0 rounded-sm"
                style={{
                  left: `${left}%`,
                  width: `${size}px`,
                  height: `${size * 0.6}px`,
                  backgroundColor: hue,
                  animation: `celebrate-fall ${duration}s ease-in ${delay}s forwards`,
                  opacity: 0,
                }}
              />
            );
          })}
        </div>
      ) : null}
    </div>
  );
}

/** The three month totals share one shallow glass board, sized to sit
 * comfortably narrowed under the donut. */
function MiniStat({ label, value }: { label: string; value: string }) {
  return (
    <div className="glass-tint relative min-w-0 overflow-hidden rounded-xl border px-1.5 py-2.5 text-center">
      <p className="truncate text-[8.5px] font-bold uppercase tracking-[0.1em] text-muted">
        {label}
      </p>
      <p className="num mt-0.5 truncate text-[13px] font-bold leading-tight text-ink">
        {value}
      </p>
    </div>
  );
}

function Count({ value }: { value: number }) {
  return (
    <span className="num -translate-y-[3px] text-[9px] font-bold opacity-70">{value}</span>
  );
}

/** "2026-11" → "November": the row header chip drops the year so it always fits. */
function monthName(month: string) {
  return MONTH_NAMES[Number(month.slice(5, 7)) - 1] ?? month;
}

/** "Class 8" → "8", so a row can read "Class: 8" and a chip "Class: 8". */
function shortLabel(name: string, prefix: RegExp) {
  return name === '—' ? '—' : name.replace(prefix, '');
}

/** "4 PM - 5 PM" → "4pm - 5pm": a short time that fits the batch chip. */
function compactSlotLabel(name: string) {
  return name.replace(/(\d{1,2})\s*(AM|PM)\b/gi, (_, hour: string, meridiem: string) =>
    `${hour}${meridiem.toLowerCase()}`,
  );
}

function ChipSelect({
  value,
  onChange,
  ariaLabel,
  prefix,
  display,
  hidePrefix = false,
  compact = false,
  children,
}: {
  value: string;
  onChange: (value: string) => void;
  ariaLabel: string;
  prefix: string;
  display: string;
  hidePrefix?: boolean;
  compact?: boolean;
  children: ReactNode;
}) {
  return (
    <label
      className={clsx(
        'tap relative flex h-9 w-auto shrink-0 cursor-pointer items-center justify-between gap-1 rounded-full border px-[7px] font-semibold',
        compact ? 'max-w-none text-[10.5px] tracking-[-0.01em]' : 'max-w-[124px] text-[11px]',
        value
          ? 'border-brand/50 bg-brand-soft text-brand shadow-[0_1px_2px_rgba(9,61,45,0.08)]'
          : 'border-brand/25 bg-brand-soft/60 text-ink-soft hover:border-brand/55 hover:text-brand',
      )}
    >
      <span className={clsx('min-w-0', compact ? 'whitespace-nowrap' : 'truncate')}>
        {hidePrefix ? null : <span className="font-medium text-brand/70">{prefix}:</span>}{' '}
        {display}
      </span>
      <ChevronDown className="size-3.5 shrink-0 opacity-70" aria-hidden />
      <select
        value={value}
        onChange={(event) => onChange(event.target.value)}
        aria-label={ariaLabel}
        className="absolute inset-0 h-full w-full cursor-pointer opacity-0"
      >
        {children}
      </select>
    </label>
  );
}

function FilterButton({
  active,
  tone,
  onClick,
  children,
}: {
  active: boolean;
  tone: FilterTone;
  onClick: () => void;
  children: ReactNode;
}) {
  const activeClass =
    tone === 'unpaid'
      ? 'border-danger/35 bg-danger-soft text-danger'
      : 'border-success/35 bg-success-soft text-success';

  return (
    <button
      type="button"
      onClick={onClick}
      aria-pressed={active}
      className={clsx(
        'tap flex h-7 items-center gap-1 rounded-full border px-2.5 text-[10.5px] font-bold shadow-[0_2px_8px_-4px_rgba(9,61,45,0.1)]',
        active
          ? activeClass
          : 'border-line bg-surface text-ink-soft shadow-xs hover:border-line-strong hover:text-ink',
      )}
    >
      {children}
      {active ? <X className="size-2.5 opacity-70" strokeWidth={3} aria-hidden /> : null}
    </button>
  );
}

function HomeSkeleton() {
  return (
    <div className="mx-auto w-full max-w-[460px] md:max-w-none">
      <div className="rounded-2xl border border-line bg-surface p-4">
        <div className="mx-auto aspect-square w-[min(70vw,240px)] animate-pulse rounded-full bg-neutral-100" />
      </div>
      <div className="mt-3 h-11 animate-pulse rounded-xl border border-line bg-surface" />
      <div className="mt-5 h-4 w-24 animate-pulse rounded bg-neutral-200/70" />
      <div className="mt-2 h-40 animate-pulse rounded-2xl border border-line bg-surface" />
    </div>
  );
}
