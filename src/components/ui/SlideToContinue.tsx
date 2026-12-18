import { useRef, useState, type PointerEvent as ReactPointerEvent } from 'react';
import { ChevronsRight } from 'lucide-react';
import clsx from 'clsx';

const KNOB = 56;

/**
 * A knob you drag to the right. A plain tap slides it across on its own, so it
 * never traps someone who expects a button. Used on the student link screens.
 */
export function SlideToContinue({
  label,
  hint,
  busy = false,
  onDone,
}: {
  label: string;
  hint: string;
  busy?: boolean;
  onDone: () => void;
}) {
  const trackRef = useRef<HTMLDivElement | null>(null);
  const [offset, setOffset] = useState(0);
  const [dragging, setDragging] = useState(false);
  const [done, setDone] = useState(false);
  const startX = useRef(0);
  const moved = useRef(0);
  const finished = useRef(false);

  const travel = () => Math.max(0, (trackRef.current?.clientWidth ?? 0) - KNOB - 8);

  const complete = () => {
    if (finished.current || busy) return;
    finished.current = true;
    setDone(true);
    setDragging(false);
    setOffset(travel());
    window.setTimeout(onDone, 380);
  };

  const onPointerDown = (event: ReactPointerEvent<HTMLButtonElement>) => {
    if (finished.current || busy) return;
    event.currentTarget.setPointerCapture(event.pointerId);
    startX.current = event.clientX - offset;
    moved.current = 0;
    setDragging(true);
  };

  const onPointerMove = (event: ReactPointerEvent<HTMLButtonElement>) => {
    if (!dragging || finished.current) return;
    const next = Math.min(Math.max(0, event.clientX - startX.current), travel());
    moved.current += Math.abs(next - offset);
    setOffset(next);
  };

  const onPointerUp = () => {
    if (!dragging || finished.current) return;
    setDragging(false);
    if (offset >= travel() * 0.62 || moved.current < 8) complete();
    else setOffset(0);
  };

  return (
    <div>
      <div
        ref={trackRef}
        className="relative h-16 w-full overflow-hidden rounded-full border border-line bg-surface-2 shadow-[inset_0_1px_2px_rgba(74,60,44,0.08)]"
      >
        {/* The fill grows from the left edge with a scale, not a width, so the
            bar never forces a layout pass while the knob moves. */}
        <span
          className={clsx(
            'absolute inset-y-1 left-1 origin-left rounded-full bg-brand-soft',
            !dragging && 'transition-transform duration-300 ease-out',
          )}
          style={{
            width: KNOB + 8,
            transform: `scaleX(${(Math.round(offset) + KNOB + 8) / (KNOB + 8)})`,
          }}
          aria-hidden
        />
        <span className="pointer-events-none absolute inset-0 flex items-center justify-center pl-14 text-[13px] font-semibold text-muted">
          {label}
        </span>
        <button
          type="button"
          aria-label={label}
          disabled={busy}
          onPointerDown={onPointerDown}
          onPointerMove={onPointerMove}
          onPointerUp={onPointerUp}
          onPointerCancel={onPointerUp}
          onKeyDown={(event) => {
            if (event.key === 'Enter' || event.key === ' ' || event.key === 'ArrowRight') {
              event.preventDefault();
              complete();
            }
          }}
          className={clsx(
            'absolute left-1 top-1 grid size-14 touch-none place-items-center rounded-full bg-brand text-white',
            'shadow-[0_10px_22px_-10px_rgba(169,88,62,0.9)] active:cursor-grabbing disabled:opacity-70',
            !dragging && 'transition-transform duration-[380ms] ease-[cubic-bezier(0.22,1,0.36,1)]',
          )}
          style={{ transform: `translateX(${offset}px)`, cursor: dragging ? 'grabbing' : 'grab' }}
        >
          <ChevronsRight className="size-5" strokeWidth={2.5} aria-hidden />
        </button>
      </div>
      <p className={clsx('mt-2.5 text-center text-[11.5px] text-muted', done && 'opacity-0')}>
        {hint}
      </p>
    </div>
  );
}
