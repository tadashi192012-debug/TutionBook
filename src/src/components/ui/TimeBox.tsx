import clsx from 'clsx';
import { Input } from './Field';

export type Meridiem = 'AM' | 'PM';

/** Just the two hours a batch is named after. */
export interface TimeRangeDraft {
  start: string;
  startMeridiem: Meridiem;
  end: string;
  endMeridiem: Meridiem;
}

export const emptyTimeRange = (): TimeRangeDraft => ({
  start: '',
  startMeridiem: 'AM',
  end: '',
  endMeridiem: 'AM',
});

export const isValidHour = (value: string) => {
  const hour = Number(value);
  return Number.isInteger(hour) && hour >= 1 && hour <= 12;
};

export const timeLabel = (hour: string, meridiem: Meridiem) => `${Number(hour)} ${meridiem}`;

/** "5 PM - 6 AM" — the batch name, derived from the two hours. */
export const timeRangeLabel = (range: TimeRangeDraft) =>
  `${timeLabel(range.start, range.startMeridiem)} - ${timeLabel(range.end, range.endMeridiem)}`;

/** Reads a batch name like "5 PM - 6 AM" back into the two hours. */
export function parseTimeRange(name: string): TimeRangeDraft | null {
  const match = /^(\d{1,2})\s*(AM|PM)\s*[-–]\s*(\d{1,2})\s*(AM|PM)$/i.exec(name.trim());
  if (!match) return null;
  const start = match[1];
  const end = match[3];
  if (!isValidHour(start) || !isValidHour(end)) return null;
  return {
    start,
    startMeridiem: match[2].toUpperCase() as Meridiem,
    end,
    endMeridiem: match[4].toUpperCase() as Meridiem,
  };
}

/**
 * One hour box and a clear AM / PM switch. The switch pill slides from side to
 * side, and tapping it never blurs the hour box, so the phone keyboard stays
 * open while the tutor picks the half of the day.
 */
export function TimeBox({
  label,
  hour,
  meridiem,
  onHour,
  onMeridiem,
  onEnter,
}: {
  label: string;
  hour: string;
  meridiem: Meridiem;
  onHour: (value: string) => void;
  onMeridiem: (value: Meridiem) => void;
  onEnter: () => void;
}) {
  return (
    <div className="flex min-w-0 flex-1 items-center gap-1.5">
      <span className="w-14 shrink-0">
        <Input
          aria-label={label}
          // type=search keeps Chrome's autofill bar (key and card icons) away
          // above the keyboard. inputMode keeps the number pad.
          type="search"
          inputMode="numeric"
          pattern="[0-9]*"
          maxLength={2}
          autoComplete="off"
          autoCorrect="off"
          autoCapitalize="off"
          spellCheck={false}
          value={hour}
          placeholder="5"
          className="text-center [&::-webkit-search-cancel-button]:hidden [&::-webkit-search-decoration]:hidden"
          onChange={(event) => onHour(event.target.value.replace(/\D/g, '').slice(0, 2))}
          onKeyDown={(event) => {
            if (event.key === 'Enter') onEnter();
          }}
        />
      </span>
      <div
        className="relative flex shrink-0 items-center rounded-full border border-line bg-surface-2 p-0.5"
        role="group"
        aria-label={`${label} AM or PM`}
      >
        <span
          aria-hidden
          className={clsx(
            'pointer-events-none absolute inset-y-0.5 left-0.5 w-10 rounded-full bg-brand shadow-[inset_0_1px_0_rgba(255,255,255,0.55),0_6px_14px_-8px_rgba(16,191,160,0.9)] transition-transform duration-200 ease-out',
            meridiem === 'PM' ? 'translate-x-full' : 'translate-x-0',
          )}
        />
        {(['AM', 'PM'] as const).map((option) => (
          <button
            key={option}
            type="button"
            // Keep focus in the hour box: tapping AM or PM must not close the
            // phone keyboard. preventDefault stops the focus change, and the
            // click still goes through.
            onPointerDown={(event) => event.preventDefault()}
            onClick={() => onMeridiem(option)}
            aria-pressed={meridiem === option}
            title={`${label}: ${option}`}
            className={clsx(
              'tap relative z-10 h-8 w-10 rounded-full text-[11px] font-bold transition-colors duration-200',
              meridiem === option ? 'text-[#04231b]' : 'text-muted hover:text-ink',
            )}
          >
            {option}
          </button>
        ))}
      </div>
    </div>
  );
}
