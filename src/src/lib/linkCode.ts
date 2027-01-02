/**
 * The shape of a student link code, kept in its own tiny module so the router
 * can recognise one without pulling the Firestore SDK into the first bundle.
 */
export const CODE_LENGTH = 5;

const CODE_PATTERN = new RegExp(`^[a-z0-9]{${CODE_LENGTH}}$`);

/** True for something shaped like a link code rather than a page name. */
export function isPortalCode(value: string): boolean {
  return CODE_PATTERN.test(value.trim().toLowerCase());
}
