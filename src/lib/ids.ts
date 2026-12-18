/**
 * Record ids that are derived from what the record means.
 *
 * A fee record is "this student, this month" — so its id is built from those
 * two values. Generating a month twice therefore overwrites the same record
 * instead of adding a duplicate.
 */

export function invoiceId(studentId: string, month: string): string {
  return `inv_${studentId}_${month}`;
}
