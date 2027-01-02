/**
 * The owner's analytics dashboard.
 *
 * Only these Firebase accounts see the analytics dashboard. Put your own
 * Firebase login email here and in firestore.rules. A build value
 * VITE_ADMIN_EMAILS (comma separated) overrides this list.
 */
const env = (import.meta.env as Record<string, string | undefined>).VITE_ADMIN_EMAILS;
const FALLBACK = 'admin@tuitionmark.app';

export const ADMIN_EMAILS: string[] = (env || FALLBACK)
  .split(',')
  .map((email) => email.trim().toLowerCase())
  .filter(Boolean);

export function isAdminEmail(email: string | null | undefined): boolean {
  if (!email) return false;
  return ADMIN_EMAILS.includes(email.trim().toLowerCase());
}

/** The home page for a signed-in account: the owner dashboard, or the app. */
export function homeFor(email: string | null | undefined): string {
  return isAdminEmail(email) ? '/admin' : '/app';
}
