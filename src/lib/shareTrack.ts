import { readAccount } from './account';
import { firebaseConfig } from './firebase';

/**
 * Visit and Install-click tracking for shared install links.
 *
 * A share link looks like  https://site/install?r=abc12345 .
 * When a visitor opens it, this module keeps one anonymous visit record in
 * Firestore (shareLinks/{code}/visits/{visitId}):
 *   - how long the page was visible (active time, not background time)
 *   - how many times the Install button was pressed, and when
 *   - what the browser did (prompt accepted, dismissed, or guide opened)
 *   - basic device and browser names
 *
 * It stores no name, email, phone or account of the visitor. Nothing is shown
 * to the visitor.
 *
 * Writes go through the Firestore REST API with fetch(keepalive) so the final
 * time is saved when the tab closes, and so the main app bundle stays light.
 */
export const SHARE_PARAM = 'r';

const CODE_RE = /^[a-z0-9]{6,16}$/;
const REF_KEY = 'tb:share-ref';
const VISIT_KEY = 'tb:share-visit:';
const TICK_MS = 5000;
const SEND_MS = 10000;

export function normalizeShareCode(value: string | null | undefined): string {
  if (!value) return '';
  const code = value.trim().toLowerCase();
  return CODE_RE.test(code) ? code : '';
}

export function makeShareCode(length = 8): string {
  const alphabet = 'abcdefghjkmnpqrstuvwxyz23456789';
  const bytes = new Uint8Array(length);
  if (typeof crypto !== 'undefined' && 'getRandomValues' in crypto) {
    crypto.getRandomValues(bytes);
  } else {
    for (let i = 0; i < length; i += 1) bytes[i] = Math.floor(Math.random() * 256);
  }
  let code = '';
  for (const byte of bytes) code += alphabet[byte % alphabet.length];
  return code;
}

export function shareLinkFor(code: string): string {
  const origin = typeof window === 'undefined' ? '' : window.location.origin;
  return `${origin}/install?${SHARE_PARAM}=${code}`;
}

type VisitState = {
  id: string;
  createdAt: number;
  activeMs: number;
  clicks: number;
  clickTimes: number[];
  accepted: number;
  dismissed: number;
  guide: number;
  installed: boolean;
};

type ClientInfo = { platform: string; browser: string; device: string };

let started = false;
let active = false;
let paused = false;
let code = '';
let state: VisitState | null = null;
let client: ClientInfo | null = null;
let created = false;
let tickAt = 0;
let lastSentAt = 0;
let timer: number | null = null;
let queue: Promise<void> = Promise.resolve();

const projectId = firebaseConfig.projectId || '';
const apiKey = firebaseConfig.apiKey || '';

function newId(): string {
  try {
    if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
      return crypto.randomUUID();
    }
  } catch {
    // Fall through to the random id below.
  }
  return `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 12)}`;
}

function standaloneNow(): boolean {
  if (typeof window === 'undefined') return false;
  const nav = window.navigator as Navigator & { standalone?: boolean };
  try {
    return (
      window.matchMedia('(display-mode: standalone)').matches ||
      window.matchMedia('(display-mode: fullscreen)').matches ||
      window.matchMedia('(display-mode: minimal-ui)').matches ||
      nav.standalone === true
    );
  } catch {
    return false;
  }
}

function readSession(key: string): string {
  try {
    return window.sessionStorage.getItem(key) ?? '';
  } catch {
    return '';
  }
}

function writeSession(key: string, value: string): void {
  try {
    window.sessionStorage.setItem(key, value);
  } catch {
    // A strict browser may block sessionStorage; tracking still works in memory.
  }
}

function detectClient(): ClientInfo {
  const ua = typeof navigator === 'undefined' ? '' : navigator.userAgent || '';
  const touch = typeof navigator === 'undefined' ? 0 : navigator.maxTouchPoints || 0;
  const ipad = /iPad/i.test(ua) || (/Macintosh/i.test(ua) && touch > 1);
  const iphone = /iPhone|iPod/i.test(ua);
  const android = !ipad && !iphone && /Android/i.test(ua);

  let platform = 'Other';
  if (ipad) platform = 'iPadOS';
  else if (iphone) platform = 'iOS';
  else if (android) platform = 'Android';
  else if (/Windows/i.test(ua)) platform = 'Windows';
  else if (/CrOS/i.test(ua)) platform = 'ChromeOS';
  else if (/Macintosh|Mac OS X/i.test(ua)) platform = 'macOS';
  else if (/Linux/i.test(ua)) platform = 'Linux';

  let browser = 'Other';
  if (/EdgA|EdgiOS|Edg\//i.test(ua)) browser = 'Edge';
  else if (/OPR\/|OPiOS/i.test(ua)) browser = 'Opera';
  else if (/SamsungBrowser/i.test(ua)) browser = 'Samsung Internet';
  else if (/Brave/i.test(ua)) browser = 'Brave';
  else if (/FxiOS|Firefox\//i.test(ua)) browser = 'Firefox';
  else if (/CriOS|Chrome\/|Chromium\//i.test(ua)) browser = 'Chrome';
  else if (/Safari\//i.test(ua) && /Version\//i.test(ua)) browser = 'Safari';

  let device = 'Desktop';
  if (ipad) device = 'iPad';
  else if (iphone) device = 'iPhone';
  else if (android) device = /Mobile/i.test(ua) ? 'Android phone' : 'Android tablet';

  return { platform, browser, device };
}

function loadVisit(codeValue: string): VisitState {
  const raw = readSession(VISIT_KEY + codeValue);
  if (raw) {
    try {
      const saved = JSON.parse(raw) as Partial<VisitState> | null;
      if (saved && typeof saved.id === 'string' && saved.id) {
        return {
          id: saved.id,
          createdAt: typeof saved.createdAt === 'number' ? saved.createdAt : Date.now(),
          activeMs: typeof saved.activeMs === 'number' && saved.activeMs >= 0 ? saved.activeMs : 0,
          clicks: typeof saved.clicks === 'number' && saved.clicks >= 0 ? saved.clicks : 0,
          clickTimes: Array.isArray(saved.clickTimes)
            ? saved.clickTimes.filter((value): value is number => typeof value === 'number').slice(0, 50)
            : [],
          accepted: typeof saved.accepted === 'number' && saved.accepted >= 0 ? saved.accepted : 0,
          dismissed: typeof saved.dismissed === 'number' && saved.dismissed >= 0 ? saved.dismissed : 0,
          guide: typeof saved.guide === 'number' && saved.guide >= 0 ? saved.guide : 0,
          installed: saved.installed === true,
        };
      }
    } catch {
      // A broken note starts a fresh visit.
    }
  }
  return {
    id: newId(),
    createdAt: Date.now(),
    activeMs: 0,
    clicks: 0,
    clickTimes: [],
    accepted: 0,
    dismissed: 0,
    guide: 0,
    installed: false,
  };
}

function saveVisit(): void {
  if (!code || !state) return;
  writeSession(VISIT_KEY + code, JSON.stringify(state));
}

type RestValue =
  | { stringValue: string }
  | { integerValue: string }
  | { booleanValue: boolean }
  | { arrayValue: { values: { integerValue: string }[] } };

const str = (value: string): RestValue => ({ stringValue: value });
const int = (value: number): RestValue => ({ integerValue: String(Math.max(0, Math.round(value))) });
const bool = (value: boolean): RestValue => ({ booleanValue: value });
const intList = (values: number[]): RestValue => ({
  arrayValue: { values: values.slice(0, 50).map((value) => ({ integerValue: String(Math.round(value)) })) },
});

function documentName(): string {
  return `projects/${projectId}/databases/(default)/documents/shareLinks/${code}/visits/${state?.id ?? ''}`;
}

function createFields(): Record<string, RestValue> {
  if (!state || !client) return {};
  return {
    code: str(code),
    startedAt: int(state.createdAt),
    durationMs: int(state.activeMs),
    lastSeen: int(Date.now()),
    clicks: int(state.clicks),
    clickTimes: intList(state.clickTimes),
    accepted: int(state.accepted),
    dismissed: int(state.dismissed),
    guide: int(state.guide),
    installed: bool(state.installed),
    platform: str(client.platform),
    browser: str(client.browser),
    device: str(client.device),
  };
}

function patchFields(): Record<string, RestValue> {
  const all = createFields();
  const keys = ['durationMs', 'lastSeen', 'clicks', 'clickTimes', 'accepted', 'dismissed', 'guide', 'installed'];
  const out: Record<string, RestValue> = {};
  for (const key of keys) {
    if (all[key]) out[key] = all[key];
  }
  return out;
}

/** Create the visit record. "exists" means this tab reloaded the same visit. */
async function createVisit(keepalive: boolean): Promise<'ok' | 'exists' | 'fail'> {
  if (!projectId || !apiKey || !state || !client) return 'fail';
  const url =
    `https://firestore.googleapis.com/v1/projects/${projectId}/databases/(default)/documents/shareLinks/${code}/visits` +
    `?documentId=${encodeURIComponent(state.id)}&key=${encodeURIComponent(apiKey)}`;
  try {
    const res = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ fields: createFields() }),
      keepalive,
    });
    if (res.ok) return 'ok';
    if (res.status === 409) return 'exists';
    return 'fail';
  } catch {
    return 'fail';
  }
}

async function patchVisit(keepalive: boolean): Promise<void> {
  if (!projectId || !apiKey || !state) return;
  const mask = ['durationMs', 'lastSeen', 'clicks', 'clickTimes', 'accepted', 'dismissed', 'guide', 'installed']
    .map((name) => `updateMask.fieldPaths=${name}`)
    .join('&');
  const url = `https://firestore.googleapis.com/v1/${documentName()}?key=${encodeURIComponent(apiKey)}&${mask}`;
  try {
    const res = await fetch(url, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ fields: patchFields() }),
      keepalive,
    });
    if (res.status === 404) created = false;
  } catch {
    // Offline or blocked: the next tick tries again.
  }
}

async function sendState(keepalive: boolean): Promise<void> {
  if (!active || !state || !client) return;
  if (!created) {
    const result = await createVisit(keepalive);
    if (result === 'fail') return;
    created = true;
    if (result === 'ok') return;
  }
  await patchVisit(keepalive);
}

/** One write path at a time, so an older update never overwrites a newer one. */
function queueSend(keepalive: boolean): void {
  queue = queue.then(() => sendState(keepalive)).catch(() => {});
}

/** Add the time since the last tick while the page is visible. */
function accumulate(): void {
  if (!state || paused) return;
  const now = Date.now();
  if (tickAt > 0) {
    const delta = now - tickAt;
    if (delta > 0) state.activeMs += Math.min(delta, 60000);
  }
  tickAt = now;
}

function onTick(): void {
  if (!state) return;
  accumulate();
  const now = Date.now();
  if (now - lastSentAt >= SEND_MS) {
    saveVisit();
    lastSentAt = now;
    queueSend(false);
  }
}

function onVisibility(): void {
  if (!active || !state) return;
  if (document.visibilityState === 'hidden') {
    accumulate();
    paused = true;
    saveVisit();
    lastSentAt = Date.now();
    queueSend(true);
  } else {
    paused = false;
    tickAt = Date.now();
  }
}

function onPageHide(): void {
  if (!active || !state) return;
  accumulate();
  paused = true;
  saveVisit();
  lastSentAt = Date.now();
  queueSend(true);
}

/** Start tracking when this tab came from a share link. Safe to call once. */
export function startShareTracking(): void {
  if (started || typeof window === 'undefined' || typeof document === 'undefined') return;
  started = true;

  // The installed app and the owner's own signed-in browser are not counted.
  if (standaloneNow()) return;
  try {
    if (readAccount()) return;
  } catch {
    // No local account note: continue as a visitor.
  }

  let incoming = '';
  try {
    incoming = normalizeShareCode(new URLSearchParams(window.location.search).get(SHARE_PARAM));
  } catch {
    incoming = '';
  }
  if (incoming) writeSession(REF_KEY, incoming);

  const stored = normalizeShareCode(readSession(REF_KEY));
  code = incoming || stored;
  if (!code) return;

  state = loadVisit(code);
  client = detectClient();
  active = true;
  paused = document.visibilityState === 'hidden';
  tickAt = Date.now();
  lastSentAt = Date.now();
  created = false;
  saveVisit();

  document.addEventListener('visibilitychange', onVisibility);
  window.addEventListener('pagehide', onPageHide);
  timer = window.setInterval(onTick, TICK_MS);

  // First write happens at once, so the visit is counted as soon as it opens.
  queueSend(true);
}

/** One press of an Install button in a shared-link visit. */
export function recordInstallClick(): void {
  if (!active || !state) return;
  state.clicks += 1;
  state.clickTimes = [...state.clickTimes.slice(-49), Date.now()];
  saveVisit();
  lastSentAt = Date.now();
  queueSend(true);
}

/** What the browser did after that press. */
export function recordInstallOutcome(outcome: 'accepted' | 'dismissed' | 'unavailable'): void {
  if (!active || !state) return;
  if (outcome === 'accepted') {
    state.accepted += 1;
    state.installed = true;
  } else if (outcome === 'dismissed') {
    state.dismissed += 1;
  } else {
    state.guide += 1;
  }
  saveVisit();
  lastSentAt = Date.now();
  queueSend(true);
}

/** The browser fired appinstalled for this visit. */
export function recordInstalled(): void {
  if (!active || !state || state.installed) return;
  state.installed = true;
  saveVisit();
  lastSentAt = Date.now();
  queueSend(true);
}

/** For tests and cleanup only. */
export function stopShareTracking(): void {
  if (!active) return;
  onPageHide();
  active = false;
  if (timer !== null) window.clearInterval(timer);
  timer = null;
  document.removeEventListener('visibilitychange', onVisibility);
  window.removeEventListener('pagehide', onPageHide);
}
