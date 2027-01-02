/**
 * Website analytics for the owner dashboard.
 *
 * - One browser page load on the website is one visit. The installed app
 *   (standalone) is never counted.
 * - A visitor is one browser: a random id kept in this browser. That browser's
 *   first visit is a new visitor; later visits are visits of the same person.
 * - Clicks on "Install for free" and "Use in browser" are counted one by one.
 *
 * For accuracy:
 * - Every event has a client-made id and is written to that fixed document id,
 *   so a retry can never store the same event twice.
 * - Events wait in localStorage until Firestore confirms them, then flush on
 *   the next connection or the next visit.
 * - Writes go straight to Firestore's REST endpoint with a small fetch. The
 *   heavy Firebase SDK never loads on the website, so the page stays fast.
 * - Nothing runs on the first paint; the caller starts this after load.
 */
import { firebaseConfig } from './firebase';

const EVENTS = 'analytics_events';
const VISITORS = 'visitors';
const QUEUE_KEY = 'tb:analytics:queue:v1';
const VISITOR_KEY = 'tb:analytics:visitor:v1';
const MAX_QUEUE = 2000;
const RETRY_MS = 6000;

export type TrackEventType = 'visit' | 'install_click' | 'browser_click';

interface VisitorState {
  id: string;
  firstAt: number;
  visits: number;
}

interface QueueItem {
  id: string;
  type: TrackEventType;
  event: Record<string, unknown>;
  visitorId: string;
  visitorNew: boolean;
  visitorVisits: number;
}

function makeId(): string {
  try {
    if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
      return crypto.randomUUID();
    }
  } catch {
    // Fall through to the random id below.
  }
  return `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 12)}-${Math.random()
    .toString(36)
    .slice(2, 12)}`;
}

/** Same answers as the install system: operating system, browser, device. */
function detectDevice(): { os: string; browser: string; device: string } {
  if (typeof navigator === 'undefined') return { os: 'other', browser: 'other', device: 'desktop' };
  const nav = navigator as Navigator & { userAgentData?: { platform?: string } };
  const ua = nav.userAgent || '';
  const platform = nav.userAgentData?.platform || nav.platform || '';
  const touchPoints = nav.maxTouchPoints || 0;

  const iPhone = /iPhone|iPod/i.test(ua);
  const iPad =
    /iPad/i.test(ua) || ((platform === 'MacIntel' || /Macintosh/i.test(ua)) && touchPoints > 1);
  const isIos = iPhone || iPad;
  const isAndroid = !isIos && /Android/i.test(ua);

  let os = 'other';
  if (iPad) os = 'ipados';
  else if (iPhone) os = 'ios';
  else if (isAndroid) os = 'android';
  else if (/Windows/i.test(ua) || platform === 'Windows') os = 'windows';
  else if (/CrOS/i.test(ua)) os = 'chromeos';
  else if (/Macintosh|Mac OS X/i.test(ua) || platform === 'MacIntel' || platform === 'macOS')
    os = 'macos';
  else if (/Linux/i.test(ua) || platform === 'Linux') os = 'linux';

  let browser = 'other';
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

  let device = 'desktop';
  if (iPad) device = 'tablet';
  else if (iPhone || (isAndroid && /Mobile/i.test(ua))) device = 'phone';
  else if (isAndroid) device = 'tablet';

  return { os, browser, device };
}

function readQueue(): QueueItem[] {
  try {
    const raw = window.localStorage.getItem(QUEUE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as QueueItem[] | null;
    if (!Array.isArray(parsed)) return [];
    return parsed.filter(
      (item) =>
        item &&
        typeof item.id === 'string' &&
        typeof item.type === 'string' &&
        item.event &&
        typeof item.event === 'object',
    );
  } catch {
    return [];
  }
}

function writeQueue(queue: QueueItem[]): void {
  try {
    window.localStorage.setItem(QUEUE_KEY, JSON.stringify(queue));
  } catch {
    // Storage blocked: the write below still tries to send right away.
  }
}

/** The visitor id of this browser, plus whether this is its first visit. */
function readVisitor(): { state: VisitorState; isNew: boolean } {
  const now = Date.now();
  try {
    const raw = window.localStorage.getItem(VISITOR_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as Partial<VisitorState> | null;
      if (parsed && typeof parsed.id === 'string' && parsed.id) {
        return {
          state: {
            id: parsed.id,
            firstAt: typeof parsed.firstAt === 'number' ? parsed.firstAt : now,
            visits:
              typeof parsed.visits === 'number' && parsed.visits > 0 ? Math.floor(parsed.visits) : 0,
          },
          isNew: false,
        };
      }
    }
  } catch {
    // Storage blocked: count this page load as a fresh visitor.
  }
  return { state: { id: makeId(), firstAt: now, visits: 0 }, isNew: true };
}

function writeVisitor(state: VisitorState): void {
  try {
    window.localStorage.setItem(VISITOR_KEY, JSON.stringify(state));
  } catch {
    // Storage blocked: the visit is still sent; the next load starts again.
  }
}

function enqueue(type: TrackEventType, extra: Record<string, unknown>): void {
  if (typeof window === 'undefined') return;
  const device = detectDevice();
  const visitor = readVisitor();
  const ts = Date.now();

  let visitorNew = false;
  let visitorVisits = 0;
  if (type === 'visit') {
    visitorNew = visitor.isNew;
    visitorVisits = visitor.state.visits + 1;
    writeVisitor({ ...visitor.state, visits: visitorVisits });
  }

  const event: Record<string, unknown> = {
    type,
    ts,
    visitorId: visitor.state.id,
    path: window.location.pathname || '/',
    referrer: document.referrer || '',
    os: device.os,
    browser: device.browser,
    device: device.device,
    lang: navigator.language || '',
    screen: `${window.screen?.width ?? 0}x${window.screen?.height ?? 0}`,
    ua: (navigator.userAgent || '').slice(0, 400),
    ...extra,
  };
  if (type === 'visit') event.newVisitor = visitorNew;

  const item: QueueItem = {
    id: makeId(),
    type,
    event,
    visitorId: visitor.state.id,
    visitorNew,
    visitorVisits,
  };

  const queue = readQueue();
  queue.push(item);
  writeQueue(queue.length > MAX_QUEUE ? queue.slice(queue.length - MAX_QUEUE) : queue);
  void flushAnalyticsQueue();
}

/* ------------------------- Firestore REST writer ------------------------- */

function restValue(value: unknown): Record<string, unknown> {
  if (typeof value === 'boolean') return { booleanValue: value };
  if (typeof value === 'number') {
    return Number.isInteger(value) ? { integerValue: String(value) } : { doubleValue: value };
  }
  if (value === null) return { nullValue: null };
  if (Array.isArray(value)) return { arrayValue: { values: value.map(restValue) } };
  if (typeof value === 'object') {
    const fields: Record<string, unknown> = {};
    for (const [key, entry] of Object.entries(value as Record<string, unknown>)) {
      if (entry !== undefined) fields[key] = restValue(entry);
    }
    return { mapValue: { fields } };
  }
  return { stringValue: String(value ?? '') };
}

function restFields(data: Record<string, unknown>): Record<string, unknown> {
  const fields: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(data)) {
    if (value !== undefined) fields[key] = restValue(value);
  }
  return fields;
}

function documentsBase(): string | null {
  const project = firebaseConfig.projectId;
  const key = firebaseConfig.apiKey;
  if (!project || !key) return null;
  return `https://firestore.googleapis.com/v1/projects/${project}/databases/(default)/documents`;
}

/** 'ok' = stored, 'drop' = refused for good, 'retry' = network/server problem. */
async function patchDocument(url: string, body: unknown): Promise<'ok' | 'drop' | 'retry'> {
  try {
    const res = await fetch(url, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
      keepalive: true,
    });
    if (res.ok) return 'ok';
    // 400 bad data, 401/403 refused by rules, 404/409 already there on retry.
    if (res.status === 400 || res.status === 401 || res.status === 403 || res.status === 404 || res.status === 409) {
      return 'drop';
    }
    return 'retry';
  } catch {
    return 'retry';
  }
}

/** Send one queued item. True means the item is done (sent or refused for good). */
async function send(item: QueueItem): Promise<boolean> {
  const base = documentsBase();
  if (!base) return true;
  const key = `key=${encodeURIComponent(firebaseConfig.apiKey || '')}`;

  // Fixed document id: a retry hits the same event document, never a copy.
  const eventResult = await patchDocument(
    `${base}/${EVENTS}/${encodeURIComponent(item.id)}?${key}`,
    { fields: restFields(item.event) },
  );
  if (eventResult === 'retry') return false;

  if (item.type === 'visit') {
    const e = item.event;
    const visitor: Record<string, unknown> = {
      visitorId: item.visitorId,
      lastSeen: e.ts,
      visits: item.visitorVisits,
      os: e.os,
      browser: e.browser,
      device: e.device,
      lang: e.lang,
      screen: e.screen,
      path: e.path,
      referrer: e.referrer,
      ua: e.ua,
    };
    if (item.visitorNew) {
      visitor.firstSeen = e.ts;
      visitor.newVisitor = true;
    }
    const mask = Object.keys(visitor)
      .map((name) => `updateMask.fieldPaths=${encodeURIComponent(name)}`)
      .join('&');
    const visitorResult = await patchDocument(
      `${base}/${VISITORS}/${encodeURIComponent(item.visitorId)}?${key}&${mask}`,
      { fields: restFields(visitor) },
    );
    if (visitorResult === 'retry') return false;
  }
  return true;
}

let flushing = false;
let retryTimer: number | null = null;

export async function flushAnalyticsQueue(): Promise<void> {
  if (flushing || typeof window === 'undefined') return;
  if (typeof navigator !== 'undefined' && navigator.onLine === false) return;
  flushing = true;
  try {
    for (let guard = 0; guard < MAX_QUEUE + 10; guard += 1) {
      const queue = readQueue();
      if (queue.length === 0) break;
      const item = queue[0];
      const done = await send(item);
      if (!done) {
        if (retryTimer === null) {
          retryTimer = window.setTimeout(() => {
            retryTimer = null;
            void flushAnalyticsQueue();
          }, RETRY_MS);
        }
        break;
      }
      writeQueue(readQueue().filter((entry) => entry.id !== item.id));
    }
  } finally {
    flushing = false;
  }
}

let visitTracked = false;

/** One website visit. Called once per page load after the screen is ready. */
export function trackVisit(): void {
  if (visitTracked) return;
  visitTracked = true;
  enqueue('visit', {});
}

/** One click on an "Install for free" button (hero, bottom banner, menu, sidebar). */
export function trackInstallClick(source: string): void {
  enqueue('install_click', { source: source || 'button' });
}

/** One click on a "Use in browser" button (hero or menu). */
export function trackBrowserClick(source: string): void {
  enqueue('browser_click', { source: source || 'button' });
}

if (typeof window !== 'undefined') {
  window.addEventListener('online', () => void flushAnalyticsQueue());
  window.addEventListener('pageshow', () => void flushAnalyticsQueue());
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') void flushAnalyticsQueue();
  });
  // Anything left from an earlier visit goes out now.
  void flushAnalyticsQueue();
}
