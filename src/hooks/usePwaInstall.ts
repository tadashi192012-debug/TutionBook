import { useSyncExternalStore } from 'react';

/**
 * One shared install system for the whole app.
 *
 * The browser fires `beforeinstallprompt` once, so the event is captured as
 * early as possible (see index.html) and held here in a module store. Every
 * install button reads the same state and calls the same `requestInstall()`.
 *
 * Android / desktop Chromium: opens the genuine native browser prompt.
 * iPhone / iPad: opens the Share-menu guide (iOS has no install API).
 * Desktop browsers without a prompt: opens the browser's own install steps,
 * or a clear explanation when installation is not supported.
 */

export type PlatformOS =
  | 'android'
  | 'ios'
  | 'ipados'
  | 'windows'
  | 'macos'
  | 'linux'
  | 'chromeos'
  | 'other';

export type PlatformBrowser =
  | 'chrome'
  | 'edge'
  | 'samsung'
  | 'firefox'
  | 'safari'
  | 'opera'
  | 'brave'
  | 'other';

export type DeviceKind = 'iphone' | 'ipad' | 'phone' | 'tablet' | 'desktop';

export type DeviceInfo = {
  os: PlatformOS;
  browser: PlatformBrowser;
  device: DeviceKind;
  /** iOS or iPadOS (both use WebKit and the Share menu). */
  isIos: boolean;
  isAndroid: boolean;
  isDesktop: boolean;
  /** A browser that can fire beforeinstallprompt outside iOS. */
  isChromium: boolean;
  /** Facebook, Instagram, Messenger, TikTok and other in-app browsers. */
  inApp: boolean;
};

export type InstallStatus =
  | 'available'
  | 'instructions-required'
  | 'pending'
  | 'successful'
  | 'dismissed'
  | 'already-installed'
  | 'unavailable';

export type InstallOutcome = 'accepted' | 'dismissed' | 'unavailable';

type BeforeInstallPromptEvent = Event & {
  prompt: () => Promise<void> | void;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed'; platform: string }>;
};

type State = {
  status: InstallStatus;
  platform: DeviceInfo;
  /** The browser's native install prompt is ready to open. */
  canInstall: boolean;
  /** The app is installed (running installed, or installed and open in a tab). */
  installed: boolean;
  /** The app is running as the installed window. */
  standalone: boolean;
  /** The native prompt was accepted and the install is finishing. */
  installing: boolean;
  /** The user closed the native prompt without installing. */
  dismissed: boolean;
  /** The install just succeeded in this session. */
  justInstalled: boolean;
  /** The cross-platform install guide / instructions modal is open. */
  guideOpen: boolean;
};

type BaseState = Omit<State, 'status'>;

type InstallWindow = Window & {
  __tbInstallPrompt?: BeforeInstallPromptEvent | null;
  __tbInstallPromptCapture?: boolean;
};

/** The install survives a reload: a tab in the browser still reads "installed". */
const KEY = 'tuitionbook:app-installed';

const FALLBACK_PLATFORM: DeviceInfo = {
  os: 'other',
  browser: 'other',
  device: 'desktop',
  isIos: false,
  isAndroid: false,
  isDesktop: true,
  isChromium: false,
  inApp: false,
};

let state: State = {
  status: 'unavailable',
  platform: FALLBACK_PLATFORM,
  canInstall: false,
  installed: false,
  standalone: false,
  installing: false,
  dismissed: false,
  justInstalled: false,
  guideOpen: false,
};

let deferred: BeforeInstallPromptEvent | null = null;
let promptBusy = false;
/** Calls waiting for a late beforeinstallprompt event (install tap race). */
let promptWaiters: Array<(ok: boolean) => void> = [];
/** The browser fired appinstalled, so the install was accepted. */
let installFallback: number | null = null;
let booted = false;
const listeners = new Set<() => void>();

const subscribe = (listener: () => void) => {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
};

const snapshot = () => state;

/** Real detection: user agent plus feature checks (iPadOS reports a Mac UA). */
function detectDevice(): DeviceInfo {
  if (typeof navigator === 'undefined') return FALLBACK_PLATFORM;

  const nav = navigator as Navigator & { userAgentData?: { platform?: string } };
  const ua = nav.userAgent || '';
  const platform = nav.userAgentData?.platform || nav.platform || '';
  const touchPoints = nav.maxTouchPoints || 0;

  const uaIPhone = /iPhone|iPod/i.test(ua);
  // iPadOS 13+ replies "Macintosh" with a touch screen.
  const ipadOS =
    /iPad/i.test(ua) ||
    (platform === 'MacIntel' && touchPoints > 1) ||
    (/Macintosh/i.test(ua) && touchPoints > 1);
  const isIos = uaIPhone || ipadOS;
  const isAndroid = !isIos && /Android/i.test(ua);
  const inApp =
    /FBAN|FBAV|FB_IAB|Instagram|Messenger|Line\/|MicroMessenger|WhatsApp|Snapchat|TikTok|BytedanceWebview|musical_ly/i.test(
      ua,
    );

  let browser: PlatformBrowser = 'other';
  if (isIos) {
    if (/CriOS/i.test(ua)) browser = 'chrome';
    else if (/EdgiOS/i.test(ua)) browser = 'edge';
    else if (/FxiOS/i.test(ua)) browser = 'firefox';
    else if (/OPiOS|OPT\//i.test(ua)) browser = 'opera';
    else if (/Brave/i.test(ua)) browser = 'brave';
    else browser = 'safari';
  } else if (isAndroid) {
    if (/SamsungBrowser/i.test(ua)) browser = 'samsung';
    else if (/EdgA|Edg\//i.test(ua)) browser = 'edge';
    else if (/OPR\//i.test(ua)) browser = 'opera';
    else if (/Brave/i.test(ua)) browser = 'brave';
    else if (/Firefox|FxiOS/i.test(ua)) browser = 'firefox';
    else if (/Chrome|CriOS/i.test(ua)) browser = 'chrome';
  } else {
    if (/Edg\//i.test(ua)) browser = 'edge';
    else if (/OPR\//i.test(ua)) browser = 'opera';
    else if (/Brave/i.test(ua)) browser = 'brave';
    else if (/Firefox\//i.test(ua)) browser = 'firefox';
    else if (/Chrome\/|Chromium\//i.test(ua)) browser = 'chrome';
    else if (/Safari\//i.test(ua) && /Version\//i.test(ua)) browser = 'safari';
  }

  let os: PlatformOS = 'other';
  if (ipadOS) os = 'ipados';
  else if (uaIPhone) os = 'ios';
  else if (isAndroid) os = 'android';
  else if (/Windows/i.test(ua) || platform === 'Windows') os = 'windows';
  else if (/CrOS/i.test(ua)) os = 'chromeos';
  else if (/Macintosh|Mac OS X/i.test(ua) || platform === 'MacIntel' || platform === 'macOS') os = 'macos';
  else if (/Linux/i.test(ua) || platform === 'Linux') os = 'linux';

  let device: DeviceKind = 'desktop';
  if (ipadOS) device = 'ipad';
  else if (uaIPhone) device = 'iphone';
  else if (isAndroid) device = /Mobile/i.test(ua) ? 'phone' : 'tablet';

  const isDesktop = !isIos && !isAndroid;
  const isChromium =
    !isIos &&
    (browser === 'chrome' ||
      browser === 'edge' ||
      browser === 'opera' ||
      browser === 'brave' ||
      browser === 'samsung');

  return { os, browser, device, isIos, isAndroid, isDesktop, isChromium, inApp };
}

const isStandaloneMode = () => {
  if (typeof window === 'undefined') return false;
  const nav = window.navigator as Navigator & { standalone?: boolean };
  return (
    window.matchMedia('(display-mode: standalone)').matches ||
    window.matchMedia('(display-mode: fullscreen)').matches ||
    window.matchMedia('(display-mode: minimal-ui)').matches ||
    nav.standalone === true ||
    document.referrer.startsWith('android-app://')
  );
};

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

/** Platforms that have a manual path when the native prompt is not offered. */
const hasManualInstall = (platform: DeviceInfo) => {
  if (platform.inApp) return true;
  if (platform.isIos || platform.isAndroid) return true;
  if (platform.os === 'macos' && platform.browser === 'safari') return true;
  return platform.isChromium;
};

function computeStatus(next: BaseState): InstallStatus {
  if (next.installed) return next.justInstalled ? 'successful' : 'already-installed';
  if (next.installing) return 'pending';
  if (next.canInstall) return 'available';
  if (next.dismissed) return 'dismissed';
  if (hasManualInstall(next.platform)) return 'instructions-required';
  return 'unavailable';
}

/** Update only what changed: no extra renders from repeated browser events. */
function update(patch: Partial<Omit<State, 'status' | 'platform'>>) {
  let changed = false;
  (Object.keys(patch) as (keyof typeof patch)[]).forEach((key) => {
    if ((state as any)[key] !== (patch as any)[key]) changed = true;
  });
  if (!changed) return;
  const merged: BaseState = { ...state, ...patch };
  state = { ...merged, status: computeStatus(merged) };
  listeners.forEach((listener) => listener());
}

const getDeferred = (): BeforeInstallPromptEvent | null => {
  if (deferred) return deferred;
  if (typeof window === 'undefined') return null;
  return (window as InstallWindow).__tbInstallPrompt ?? null;
};

function notifyPromptWaiters(ok: boolean) {
  const waiters = promptWaiters;
  promptWaiters = [];
  waiters.forEach((resolve) => resolve(ok));
}

/** Wait a short time for the browser to offer its own install prompt. */
function waitForPrompt(timeoutMs: number): Promise<boolean> {
  if (typeof window === 'undefined') return Promise.resolve(false);
  if (getDeferred()) return Promise.resolve(true);
  return new Promise((resolve) => {
    let settled = false;
    const finish = (ok: boolean) => {
      if (settled) return;
      settled = true;
      window.clearTimeout(timer);
      promptWaiters = promptWaiters.filter((fn) => fn !== finish);
      resolve(ok);
    };
    const timer = window.setTimeout(() => finish(false), timeoutMs);
    promptWaiters.push(finish);
  });
}

function stopInstallFallback() {
  if (installFallback !== null) {
    window.clearTimeout(installFallback);
    installFallback = null;
  }
}

function markInstalled(standaloneNow: boolean, justInstalled: boolean) {
  writeFlag();
  stopInstallFallback();
  deferred = null;
  if (typeof window !== 'undefined') {
    (window as InstallWindow).__tbInstallPrompt = null;
  }
  update({
    canInstall: false,
    installed: true,
    standalone: standaloneNow,
    installing: false,
    dismissed: false,
    justInstalled: justInstalled || state.justInstalled,
    guideOpen: false,
  });
}

/**
 * Re-read the real state: an installed window counts as installed. In a
 * browser tab the saved flag stays the answer. The flag is set by the real
 * `appinstalled` event, and the browser clears it by sending
 * `beforeinstallprompt` again (the browser only offers that while the app is
 * not installed).
 */
export async function refreshInstallState() {
  if (typeof window === 'undefined') return;

  if (isStandaloneMode()) {
    markInstalled(true, !state.installed);
    return;
  }

  if (state.standalone) update({ standalone: false });
}

/** Take the browser's real install event and keep it until the user clicks. */
function capturePrompt(event: BeforeInstallPromptEvent) {
  if (typeof event.preventDefault === 'function') event.preventDefault();
  if (isStandaloneMode()) {
    markInstalled(true, false);
    return;
  }
  deferred = event;
  // The browser only offers this while the app is not installed.
  clearFlag();
  update({
    canInstall: true,
    installed: false,
    installing: false,
    dismissed: false,
    justInstalled: false,
    guideOpen: false,
  });
  notifyPromptWaiters(true);
}

function onAppInstalled() {
  deferred = null;
  (window as InstallWindow).__tbInstallPrompt = null;
  markInstalled(isStandaloneMode(), true);
}

function boot() {
  if (booted || typeof window === 'undefined') return;
  booted = true;

  const platform = detectDevice();
  const standaloneNow = isStandaloneMode();
  if (standaloneNow) writeFlag();
  const installed = standaloneNow || readFlag();

  const base: BaseState = {
    platform,
    canInstall: false,
    installed,
    standalone: standaloneNow,
    installing: false,
    dismissed: false,
    justInstalled: false,
    guideOpen: false,
  };
  state = { ...base, status: computeStatus(base) };

  const w = window as InstallWindow;

  // index.html captures beforeinstallprompt as early as possible. Fall back to
  // a direct listener only if that early script is not present.
  if (w.__tbInstallPromptCapture) {
    if (w.__tbInstallPrompt) capturePrompt(w.__tbInstallPrompt);
    window.addEventListener('tb:install-prompt', () => {
      if (w.__tbInstallPrompt) capturePrompt(w.__tbInstallPrompt);
    });
  } else {
    window.addEventListener('beforeinstallprompt', (event) => {
      capturePrompt(event as BeforeInstallPromptEvent);
    });
  }

  window.addEventListener('appinstalled', onAppInstalled);

  // Coming back to the tab is when a change made in the browser's own screens
  // shows up: ask again instead of keeping the old answer.
  window.addEventListener('focus', () => void refreshInstallState());
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') void refreshInstallState();
  });
  window.addEventListener('pageshow', () => void refreshInstallState());

  // The installed window can open while this page lives (or be simulated).
  ['standalone', 'fullscreen', 'minimal-ui'].forEach((mode) => {
    const query = window.matchMedia(`(display-mode: ${mode})`);
    const onChange = () => {
      if (isStandaloneMode()) {
        markInstalled(true, !state.installed);
      } else {
        update({ standalone: false });
        void refreshInstallState();
      }
    };
    if (typeof query.addEventListener === 'function') query.addEventListener('change', onChange);
    else if (typeof (query as any).addListener === 'function') (query as any).addListener(onChange);
  });

  void refreshInstallState();
}

/**
 * Open the browser's own install box and report what the user chose.
 * A real finish comes from the browser's `appinstalled` event. A short
 * fallback timer covers browsers that do not send that event.
 */
export async function installApp(): Promise<InstallOutcome> {
  if (typeof window === 'undefined') return 'unavailable';
  if (state.installed || isStandaloneMode()) return 'accepted';
  if (promptBusy) return 'dismissed';

  const promptEvent = getDeferred();
  if (!promptEvent) return 'unavailable';

  promptBusy = true;
  deferred = null;
  (window as InstallWindow).__tbInstallPrompt = null;
  clearFlag();
  update({
    canInstall: false,
    installing: true,
    dismissed: false,
    justInstalled: false,
    guideOpen: false,
  });

  try {
    promptEvent.prompt();
    const choice = await promptEvent.userChoice;
    if (choice && choice.outcome === 'accepted') {
      if (!state.installed) {
        update({ canInstall: false, installing: true, dismissed: false });
        // The user accepted the browser prompt. `appinstalled` marks the app
        // as installed at once; this fallback covers browsers that do not
        // send that event.
        stopInstallFallback();
        installFallback = window.setTimeout(() => {
          installFallback = null;
          if (!state.installed) markInstalled(isStandaloneMode(), true);
        }, 6000);
      }
      return 'accepted';
    }
    update({ canInstall: false, installing: false, dismissed: true });
    void refreshInstallState();
    return 'dismissed';
  } catch {
    // The prompt is gone or the browser refused it.
    update({ canInstall: false, installing: false });
    return 'unavailable';
  } finally {
    promptBusy = false;
  }
}

/**
 * The one entry point every TuitionBook install button calls.
 * Native prompt when the browser offers it; otherwise the right guide.
 */
export async function requestInstall(): Promise<InstallOutcome> {
  if (typeof window === 'undefined') return 'unavailable';

  if (state.installed || isStandaloneMode()) {
    if (!state.installed) markInstalled(true, true);
    return 'accepted';
  }
  if (promptBusy) return 'dismissed';

  // The browser can fire beforeinstallprompt just after the page loads, or
  // again after a dismissed prompt. On Chromium, wait a moment so the genuine
  // browser prompt opens instead of falling back to the manual guide.
  if (!getDeferred() && state.platform.isChromium && !state.platform.inApp) {
    await waitForPrompt(1400);
  }
  if (promptBusy) return 'dismissed';

  if (getDeferred()) {
    const outcome = await installApp();
    if (outcome !== 'unavailable' || state.installed) return outcome;
  }

  // No native prompt (iPhone, iPad, unsupported browser, or prompt not ready):
  // open the matching instructions instead of doing nothing.
  update({ guideOpen: true, dismissed: false });
  return 'unavailable';
}

export function openInstallGuide() {
  if (state.installed || isStandaloneMode()) return;
  update({ guideOpen: true, dismissed: false });
}

export function closeInstallGuide() {
  update({ guideOpen: false });
}

boot();

export function usePwaInstall() {
  return useSyncExternalStore(subscribe, snapshot, snapshot);
}
