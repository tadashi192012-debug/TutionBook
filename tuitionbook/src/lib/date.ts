/** Date helpers pinned to Asia/Dhaka (Bangladesh time). */

export const DHAKA_TZ = 'Asia/Dhaka';
export const MONTH_NAMES = [
  'January',
  'February',
  'March',
  'April',
  'May',
  'June',
  'July',
  'August',
  'September',
  'October',
  'November',
  'December',
];
export const BN_MONTHS = [
  'জানুয়ারি',
  'ফেব্রুয়ারি',
  'মার্চ',
  'এপ্রিল',
  'মে',
  'জুন',
  'জুলাই',
  'আগস্ট',
  'সেপ্টেম্বর',
  'অক্টোবর',
  'নভেম্বর',
  'ডিসেম্বর',
];

function dhakaDateParts(date: Date): { year: number; month: number; day: number } {
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone: DHAKA_TZ,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(date);
  const pick = (type: string) => Number(parts.find((p) => p.type === type)?.value ?? 0);
  return { year: pick('year'), month: pick('month'), day: pick('day') };
}

const pad = (value: number) => String(value).padStart(2, '0');

/** Today in Dhaka as YYYY-MM-DD. */
export function todayISO(date = new Date()): string {
  const { year, month, day } = dhakaDateParts(date);
  return `${year}-${pad(month)}-${pad(day)}`;
}

/** Current month in Dhaka as YYYY-MM. */
export function currentMonth(date = new Date()): string {
  return todayISO(date).slice(0, 7);
}

export function monthOf(isoDate: string): string {
  return isoDate.slice(0, 7);
}

export function isValidISODate(value: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const [y, m, d] = value.split('-').map(Number);
  if (m < 1 || m > 12 || d < 1) return false;
  return d <= new Date(y, m, 0).getDate();
}

export function isValidMonth(value: string): boolean {
  return /^\d{4}-(0[1-9]|1[0-2])$/.test(value);
}

export function addMonths(month: string, delta: number): string {
  const [year, m] = month.split('-').map(Number);
  if (!Number.isFinite(year) || !Number.isFinite(m) || m < 1 || m > 12) return month;
  const index = year * 12 + (m - 1) + delta;
  const y = Math.floor(index / 12);
  // Never use `%` here: a negative index would produce month "00".
  const nextMonth = index - y * 12 + 1;
  return `${String(Math.max(0, y)).padStart(4, '0')}-${pad(nextMonth)}`;
}

/**
 * Turns whatever a native month picker hands over into a real `YYYY-MM`.
 * Picking a year (or jumping far ahead/back) can produce shorter years or an
 * empty/invalid value — those are rejected instead of reaching the screens.
 */
export function normalizeMonth(value: string): string | null {
  const match = /^(\d{1,5})-(\d{1,2})$/.exec(value.trim());
  if (!match) return null;
  const year = Number(match[1]);
  const month = Number(match[2]);
  if (!Number.isFinite(year) || month < 1 || month > 12) return null;
  if (year < 1000 || year > 9999) return null;
  return `${String(year).padStart(4, '0')}-${pad(month)}`;
}

export function monthLabel(month: string, language: 'en' | 'bn' = 'en'): string {
  const [year, m] = month.split('-').map(Number);
  if (!year || !m) return month;
  return language === 'bn' ? `${BN_MONTHS[m - 1]} ${year}` : `${MONTH_NAMES[m - 1]} ${year}`;
}

export function shortMonthLabel(month: string): string {
  const [, m] = month.split('-').map(Number);
  return MONTH_NAMES[m - 1]?.slice(0, 3) ?? month;
}

export function daysInMonth(month: string): number {
  const [year, m] = month.split('-').map(Number);
  if (!year || !m) return 30;
  return new Date(year, m, 0).getDate();
}

export function monthRange(month: string): { start: string; end: string } {
  return { start: `${month}-01`, end: `${month}-${pad(daysInMonth(month))}` };
}

export function monthsBetween(from: string, to: string, max = 12): string[] {
  const out: string[] = [];
  let cursor = from;
  for (let i = 0; i < max && cursor <= to; i += 1) {
    out.push(cursor);
    cursor = addMonths(cursor, 1);
  }
  return out;
}

/** e.g. "22 Nov 2026" */
export function formatDate(isoDate: string): string {
  if (!isValidISODate(isoDate)) return isoDate || '—';
  const [year, month, day] = isoDate.split('-').map(Number);
  return `${pad(day)} ${MONTH_NAMES[month - 1].slice(0, 3)} ${year}`;
}

/** e.g. "Sat, 22 Nov 2026" */
export function formatDateLong(isoDate: string): string {
  if (!isValidISODate(isoDate)) return isoDate || '—';
  const [year, month, day] = isoDate.split('-').map(Number);
  const weekday = new Intl.DateTimeFormat('en-GB', {
    weekday: 'short',
    timeZone: 'UTC',
  }).format(new Date(Date.UTC(year, month - 1, day)));
  return `${weekday}, ${pad(day)} ${MONTH_NAMES[month - 1].slice(0, 3)} ${year}`;
}

export function formatDateTime(timestamp: number): string {
  if (!timestamp) return '—';
  return new Intl.DateTimeFormat('en-GB', {
    timeZone: DHAKA_TZ,
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  }).format(new Date(timestamp));
}

export function dayOfMonth(isoDate: string): number {
  return Number(isoDate.slice(8, 10));
}

export function lastNDates(days: number, from = todayISO()): string[] {
  const [y, m, d] = from.split('-').map(Number);
  const base = Date.UTC(y, m - 1, d);
  return Array.from({ length: days }, (_, i) =>
    new Date(base - (days - 1 - i) * 86_400_000).toISOString().slice(0, 10),
  );
}
