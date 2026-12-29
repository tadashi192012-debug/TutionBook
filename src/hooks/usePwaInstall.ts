import { useSyncExternalStore } from 'react';

/**
 * One shared install state for the whole app. The browser fires
 * `beforeinstallprompt` once, and both the top bar and the menu need that same
 * event, so it lives here in a module store and not in a component.
 */

type State = {
  /** The browser offered an install prompt, so the button can be shown. */
  canInstall: boolean;
  /** The app is installed (running installed, or installed and open in a tab). */
  installed: boolean;
  /** The app is running as the installed window. */
  standalone: boolean;
  /** The install prompt is open right now. */
  installing: boolean;
};

/** The install survives a reload: a tab in the browser still reads "installed". */
const KEY = 'tuitionbook:app-installed';

let state: State = { canInstall: false, installed: false, standalone: false, installing: false };
let deferred: any = null;
const listeners = new Set<() => void>();

const set = (patch: Partial<State>) => {
  state = { ...state, ...patch };
  listeners.forEach((listener) => listener());
};

const subscribe = (listener: () => void) => {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
};

const snapshot = () => state;

const standalone = () =>
  typeof window !== 'undefined' &&
  (window.matchMedia('(display-mode: standalone)').matches ||
    window.matchMedia('(display-mode: fullscreen)').matches ||
    window.matchMedia('(display-mode: minimal-ui)').matches ||
    (window.navigator as any).standalone === true);

const readFlag = () => {
  try {
    return window.localStorage.getItem(KEY) === '1';
  } catch {
    return false;
  }
};

const writeFlag = () => {
  try {
    window.localStorage.setItem(KEY, '1');
  } catch {
    // Private mode with no storage: the state still holds for this page.
  }
};

const clearFlag = () => {
  try {
    window.localStorage.removeItem(KEY);
  } catch {
    // Nothing to clear.
  }
};

const isAndroid = () =>
  typeof navigator !== 'undefined' && /Android/i.test(navigator.userAgent);

/**
 * Ask the browser itself whether the app is on this device.
 * `null` means the browser cannot answer (Firefox, Safari, or a refused call),
 * so the saved flag stays the best guess. On Android Chrome this reads the
 * manifest's `related_applications` entry for this app, so it answers true only
 * after the app is really installed. On desktop it is not used: a desktop tab
 * fires `appinstalled` only when the install is fully done.
 */
const askBrowser = async (): Promise<boolean | null> => {
  if (!isAndroid()) return null;
  const nav = window.navigator as any;
  if (typeof nav.getInstalledRelatedApps !== 'function') return null;
  try {
    const apps = await nav.getInstalledRelatedApps();
    if (!Array.isArray(apps)) return null;
    return apps.length > 0;
  } catch {
    return null;
  }
};

/** Re-read the real state: installed window, or the browser's answer. */
export async function refreshInstallState() {
  if (typeof window === 'undefined') return;

  if (standalone()) {
    writeFlag();
    set({ installed: true, standalone: true, installing: false });
    return;
  }

  const answer = await askBrowser();
  if (answer === null) return;

  if (answer) {
    writeFlag();
    set({ installed: true, standalone: false, installing: false });
  } else {
    // Chrome says the app is not on this device: the saved flag is stale.
    clearFlag();
    set({ installed: false, standalone: false });
  }
}

function boot() {
  if (typeof window === 'undefined') return;

  // Installed already: the button must never appear inside the app.
  if (standalone()) {
    writeFlag();
    set({ installed: true, standalone: true });
  } else if (readFlag()) {
    // Installed before, now open in a browser tab.
    set({ installed: true, standalone: false });
  }

  void refreshInstallState();

  window.addEventListener('beforeinstallprompt', (event: any) => {
    event.preventDefault();
    deferred = event;
    // The browser only offers this while the app is not installed, so the
    // stored flag is stale here.
    clearFlag();
    set({ canInstall: true, installed: false, installing: false });
  });

  window.addEventListener('appinstalled', () => {
    deferred = null;
    if (isAndroid() && typeof (window.navigator as any).getInstalledRelatedApps === 'function') {
      // Android Chrome fires this when the user taps Install, before the app is
      // on the phone. Keep "Installing…" and ask the browser until it confirms.
      set({ canInstall: false, installing: true });
      watchInstall();
      return;
    }
    // Desktop Chrome: this event fires when the install is fully done.
    writeFlag();
    set({ installed: true, canInstall: false, installing: false });
  });

  // Coming back to the tab is when a change made in Chrome's own screens shows
  // up: ask again instead of keeping the old answer.
  window.addEventListener('focus', () => void refreshInstallState());
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') void refreshInstallState();
  });
  window.addEventListener('pageshow', () => void refreshInstallState());
}

boot();

export type InstallOutcome = 'accepted' | 'dismissed' | 'unavailable';

let poll: number | null = null;

/**
 * While Chrome installs the app, ask the browser again and again if the app is
 * on the device. This is the real browser answer, not a timer.
 */
function watchInstall() {
  if (poll !== null) window.clearInterval(poll);
  let tries = 0;
  poll = window.setInterval(() => {
    tries += 1;
    void refreshInstallState();
    if (state.installed || tries >= 80) {
      if (poll !== null) window.clearInterval(poll);
      poll = null;
      set({ installing: false });
    }
  }, 1500);
}

/**
 * Open Chrome's own install box and report what the user chose. A real finish
 * comes only from Chrome: the `appinstalled` event (desktop) or the browser's
 * answer to `getInstalledRelatedApps()` (Android, after the app is really on
 * the device). Nothing here marks the app as installed.
 */
export async function installApp(): Promise<InstallOutcome> {
  const promptEvent = deferred;
  if (!promptEvent) return 'unavailable';
  deferred = null;
  set({ installing: true });
  let outcome: InstallOutcome = 'dismissed';
  try {
    promptEvent.prompt();
    const choice = await promptEvent.userChoice;
    if (choice && choice.outcome === 'accepted') outcome = 'accepted';
  } catch {
    // The prompt is gone or Chrome refused it.
  }
  set({ canInstall: false });
  if (outcome === 'accepted') {
    // Stay in "Installing…" and wait for the real finish signal.
    set({ installing: true });
    watchInstall();
  } else {
    set({ installing: false });
    // Dismissed: ask Chrome again so the button matches the real state.
    void refreshInstallState();
  }
  return outcome;
}

export function usePwaInstall() {
  return useSyncExternalStore(subscribe, snapshot, snapshot);
}
