import { useRef, type MutableRefObject } from 'react';
import clsx from 'clsx';

/**
 * One fee box per class.
 *
 * The first box the teacher types in leads: its amount fills every class that
 * is still empty, even when the teacher starts in the middle of the list.
 * After that, a box typed by hand never follows another one again.
 */
export function ClassFeeSetup({
  names,
  value,
  onChange,
  error,
}: {
  names: string[];
  /** Raw text per class name, so a half-typed amount survives a re-render. */
  value: Record<string, string>;
  onChange: (next: Record<string, string>) => void;
  error?: string | null;
}) {
  // Boxes already typed (or saved) keep their amount; the leader never wins.
  const touched = useRef<Set<string> | null>(null) as MutableRefObject<Set<string> | null>;
  // The row the teacher typed in first: it fills all the empty rows.
  const leader = useRef<string | null>(null);
  if (!touched.current) {
    touched.current = new Set(Object.keys(value).filter((name) => (value[name] ?? '').trim() !== ''));
  }

  const setFee = (name: string, raw: string) => {
    const next = { ...value, [name]: raw };
    const fill = leader.current === null || leader.current === name;
    if (leader.current === null) leader.current = name;
    if (fill) {
      for (const other of names) {
        if (other === name || touched.current?.has(other)) continue;
        next[other] = raw;
      }
    } else {
      touched.current?.add(name);
    }
    onChange(next);
  };

  if (names.length === 0) {
    return (
      <p className="rounded-xl border border-dashed border-line px-3 py-4 text-center text-[12.5px] text-muted">
        Pick your classes first.
      </p>
    );
  }

  return (
    <div>
      <div className="overflow-hidden rounded-xl border border-line bg-surface">
        {names.map((name, index) => (
          <label
            key={name}
            className={clsx(
              'flex items-center gap-3 px-3.5 py-2.5',
              index > 0 && 'border-t border-line',
            )}
          >
            <span className="min-w-0 flex-1 truncate text-[13.5px] font-medium text-ink">
              {name}
            </span>
            <span className="relative w-[118px] shrink-0">
              <span
                className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 text-[12.5px] text-muted"
                aria-hidden
              >
                ৳
              </span>
              <input
                aria-label={`Monthly fee for ${name}`}
                inputMode="decimal"
                value={value[name] ?? ''}
                placeholder="0"
                onChange={(event) => setFee(name, event.target.value)}
                className="num h-9 w-full rounded-lg border border-line bg-surface pl-6 pr-2 text-right text-[13.5px] font-semibold text-ink placeholder:font-normal placeholder:text-muted shadow-xs focus:border-brand focus:outline-none focus:ring-2 focus:ring-brand/15"
              />
            </span>
          </label>
        ))}
      </div>
      <p className="mt-2 text-[11px] leading-snug text-muted">
        Type the first fee and the empty classes follow it. Change any class you charge differently.
      </p>
      {error ? (
        <p role="alert" className="mt-2 text-[12px] leading-snug text-danger">
          {error}
        </p>
      ) : null}
    </div>
  );
}
