import { useSyncExternalStore } from 'react';
import { recordInstallClick, recordInstallOutcome, recordInstalled } from '../lib/shareTrack';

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
let installEventSeen = false;
let poll: number | null = null;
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
    nav.standalone === true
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

/** A browser that can answer "is the app installed on this device?" */
const canAskBrowser = () =>
  state.platform.isAndroid &&
  typeof (window.navigator as Navigator & { getInstalledRelatedApps?: unknown })
    .getInstalledRelatedApps === 'function';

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

function stopPoll() {
  if (poll !== null) {
    window.clearInterval(poll);
    poll = null;
  }
}

/**
 * Ask the browser itself whether the app is on this device.
 * `null` means the browser cannot answer (Firefox, Safari, desktop, or a
 * refused call), so the saved flag stays the best guess. On Android Chrome
 * this reads the manifest's `related_applications` entry, so it answers true
 * only after the app is really installed.
 */
async function askBrowser(): Promise<boolean | null> {
  if (typeof window === 'undefined' || !state.platform.isAndroid) return null;
  const nav = window.navigator as Navigator & {
    getInstalledRelatedApps?: () => Promise<unknown[]>;
  };
  if (typeof nav.getInstalledRelatedApps !== 'function') return null;
  try {
    const apps = await nav.getInstalledRelatedApps();
    if (!Array.isArray(apps)) return null;
    return apps.length > 0;
  } catch {
    return null;
  }
}

function markInstalled(standaloneNow: boolean, justInstalled: boolean) {
  writeFlag();
  stopPoll();
  installEventSeen = false;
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

/** Re-read the real state: installed window, or the browser's answer. */
export async function refreshInstallState() {
  if (typeof window === 'undefined') return;

  const standaloneNow = isStandaloneMode();
  if (standaloneNow) {
    markInstalled(true, !state.installed);
    return;
  }

  if (state.standalone) update({ standalone: false });

  const answer = await askBrowser();
  if (answer === null) return;

  if (answer) {
    markInstalled(false, !state.installed);
  } else {
    // Chrome says the app is not on this device: the saved flag is stale.
    clearFlag();
    update({ installed: false, standalone: false, justInstalled: false });
  }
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
  installEventSeen = true;
  recordInstalled();
  deferred = null;
  (window as InstallWindow).__tbInstallPrompt = null;

  if (canAskBrowser()) {
    // Android Chrome can fire this when the user taps Install, before the app
    // is on the phone. Keep "Installing…" and ask the browser until it agrees.
    update({ canInstall: false, installing: true, dismissed: false });
    watchInstall();
    return;
  }

  // Desktop Chromium: this event fires when the install is fully done.
  markInstalled(isStandaloneMode(), true);
}

/**
 * While the browser installs the app, ask it again and again if the app is on
 * the device. This is the real browser answer, not a timer.
 */
function watchInstall() {
  if (typeof window === 'undefined') return;
  stopPoll();
  const askable = canAskBrowser();
  const maxTries = askable ? 24 : 15;
  let tries = 0;
  poll = window.setInterval(() => {
    tries += 1;
    void refreshInstallState().then(() => {
      if (state.installed || tries >= maxTries) {
        stopPoll();
        if (!state.installed) {
          // The browser already said the install succeeded: do not throw that
          // away if getInstalledRelatedApps() cannot confirm it.
          if (installEventSeen) markInstalled(isStandaloneMode(), true);
          else update({ installing: false });
        }
      }
    });
  }, 1500);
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
 * A real finish comes only from the browser: the `appinstalled` event, or
 * `getInstalledRelatedApps()` on Android after the app is on the device.
 */
export async function installApp(): Promise<InstallOutcome> {
  if (typeof window === 'undefined') return 'unavailable';
  if (state.installed || isStandaloneMode()) return 'accepted';
  if (promptBusy) return 'dismissed';

  const promptEvent = getDeferred();
  if (!promptEvent) return 'unavailable';

  promptBusy = true;
  installEventSeen = false;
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
        watchInstall();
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
 * The core of requestInstall: native prompt when the browser offers it,
 * otherwise the right guide.
 */
async function runInstall(): Promise<InstallOutcome> {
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

/**
 * The one entry point every TuitionBook install button calls.
 * Native prompt when the browser offers it; otherwise the right guide.
 * A press and its result are counted only when the tab came from a share link.
 */
export async function requestInstall(): Promise<InstallOutcome> {
  if (typeof window === 'undefined') return 'unavailable';
  recordInstallClick();
  const outcome = await runInstall();
  recordInstallOutcome(outcome);
  return outcome;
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
