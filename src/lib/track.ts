import { readAccount } from './account';
import { isAdminEmail } from './admin';

/**
 * Tiny entry points for website analytics. Each one loads the tracker only
 * when it is needed, so the first screen never waits for it.
 */

function isStandalone(): boolean {
  if (typeof window === 'undefined') return false;
  try {
    if (
      window.matchMedia('(display-mode: standalone)').matches ||
      window.matchMedia('(display-mode: fullscreen)').matches ||
      window.matchMedia('(display-mode: minimal-ui)').matches
    ) {
      return true;
    }
    return (window.navigator as Navigator & { standalone?: boolean }).standalone === true;
  } catch {
    return false;
  }
}

let visitStarted = false;

/** One website visit per page load. The installed app is never counted. */
export function trackVisit(): void {
  if (visitStarted) return;
  visitStarted = true;
  if (isStandalone()) return;
  // The owner checking their own site is not a visitor.
  if (isAdminEmail(readAccount()?.email)) return;
  void import('./analytics')
    .then((mod) => mod.trackVisit())
    .catch(() => {});
}

/** One click on the "Install for free" button. */
export function trackInstallClick(source: string): void {
  void import('./analytics')
    .then((mod) => mod.trackInstallClick(source))
    .catch(() => {});
}

/** One click on the "Use in browser" button. */
export function trackBrowserClick(source: string): void {
  void import('./analytics')
    .then((mod) => mod.trackBrowserClick(source))
    .catch(() => {});
}
