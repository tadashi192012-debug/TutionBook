/**
 * One monthly fee per class, set once during setup.
 *
 * A student who registers through the shared link (or is added by hand) is
 * given their class's fee straight away, so the tutor never types the same
 * amount again for every new student.
 */
const KEY = 'recult:classFees:v1';

/** Class name (lowercased) → monthly fee. */
export type ClassFees = Record<string, number>;

export function classFeeKey(name: string): string {
  return name.trim().toLowerCase();
}

function cleanFee(value: unknown): number {
  const fee = Number(value);
  if (!Number.isFinite(fee) || fee <= 0) return 0;
  return Math.round(fee * 100) / 100;
}

export function readClassFees(): ClassFees {
  try {
    const raw = window.localStorage.getItem(KEY);
    if (!raw) return {};
    const parsed: unknown = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object') return {};
    const out: ClassFees = {};
    for (const [name, value] of Object.entries(parsed as Record<string, unknown>)) {
      const key = classFeeKey(name);
      const fee = cleanFee(value);
      if (key && fee > 0) out[key] = fee;
    }
    return out;
  } catch {
    return {};
  }
}

function writeClassFees(fees: ClassFees): void {
  try {
    window.localStorage.setItem(KEY, JSON.stringify(fees));
  } catch {
    // A blocked store only means the fees are asked for again next time.
  }
}

/** Saves the fees that were filled in; a blank or zero fee clears that class. */
export function saveClassFees(entries: { name: string; fee: number }[]): ClassFees {
  const fees = readClassFees();
  for (const entry of entries) {
    const key = classFeeKey(entry.name);
    if (!key) continue;
    const fee = cleanFee(entry.fee);
    if (fee > 0) fees[key] = fee;
    else delete fees[key];
  }
  writeClassFees(fees);
  return fees;
}

/** The fee for a class by name — 0 when the tutor has not set one. */
export function classFeeFor(name: string | null | undefined, fees?: ClassFees): number {
  if (!name || !name.trim()) return 0;
  return (fees ?? readClassFees())[classFeeKey(name)] ?? 0;
}
