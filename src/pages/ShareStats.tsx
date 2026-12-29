import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import clsx from 'clsx';
import {
  onAuthStateChanged,
  signInAnonymously,
  signOut as firebaseSignOut,
  type User,
} from 'firebase/auth';
import { collection, doc, getDocs, query, setDoc, where } from 'firebase/firestore';
import {
  Check,
  Copy,
  Download,
  MousePointerClick,
  Plus,
  RefreshCw,
  Share2,
  Timer,
  Users,
} from 'lucide-react';
import { PageHeader } from '../components/ui/PageHeader';
import { Card, CardBody, CardHeader } from '../components/ui/Card';
import { Button } from '../components/ui/Button';
import { Field, Input } from '../components/ui/Field';
import { Badge } from '../components/ui/Badge';
import { auth } from '../lib/firebase';
import { explainCloudError, firestore } from '../lib/firestore';
import { clearAccount, readAccount } from '../lib/account';
import { makeShareCode, shareLinkFor } from '../lib/shareTrack';

type ShareLink = { code: string; name: string; createdAt: number };

type Visit = {
  id: string;
  startedAt: number;
  durationMs: number;
  lastSeen: number;
  clicks: number;
  clickTimes: number[];
  accepted: number;
  dismissed: number;
  guide: number;
  installed: boolean;
  platform: string;
  browser: string;
  device: string;
};

function numOf(value: unknown): number {
  return typeof value === 'number' && Number.isFinite(value) ? value : 0;
}

function textOf(value: unknown): string {
  return typeof value === 'string' ? value : '';
}

function parseVisit(id: string, data: Record<string, unknown>): Visit {
  return {
    id,
    startedAt: numOf(data.startedAt),
    durationMs: numOf(data.durationMs),
    lastSeen: numOf(data.lastSeen),
    clicks: numOf(data.clicks),
    clickTimes: Array.isArray(data.clickTimes)
      ? data.clickTimes.filter((value): value is number => typeof value === 'number').slice(0, 50)
      : [],
    accepted: numOf(data.accepted),
    dismissed: numOf(data.dismissed),
    guide: numOf(data.guide),
    installed: data.installed === true,
    platform: textOf(data.platform),
    browser: textOf(data.browser),
    device: textOf(data.device),
  };
}

function formatDuration(ms: number): string {
  const total = Math.max(0, Math.round(ms / 1000));
  if (total < 60) return `${total}s`;
  const minutes = Math.floor(total / 60);
  const seconds = total % 60;
  if (minutes < 60) return `${minutes}m ${String(seconds).padStart(2, '0')}s`;
  return `${Math.floor(minutes / 60)}h ${String(minutes % 60).padStart(2, '0')}m`;
}

function formatClock(ts: number): string {
  return new Date(ts).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' });
}

function formatDateTime(ts: number): string {
  return new Date(ts).toLocaleString([], {
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

function StatTile({
  icon,
  label,
  value,
  hint,
}: {
  icon: React.ReactNode;
  label: string;
  value: string;
  hint?: string;
}) {
  return (
    <div className="rounded-xl border border-line bg-white/70 px-3.5 py-3">
      <p className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-[0.08em] text-muted">
        {icon}
        {label}
      </p>
      <p className="num mt-1 text-[22px] font-bold leading-tight text-ink">{value}</p>
      {hint ? <p className="mt-0.5 text-[11px] leading-snug text-muted">{hint}</p> : null}
    </div>
  );
}

/**
 * Share & stats: the teacher makes a dedicated install link for one person or
 * group, then sees how many people opened it, how long they stayed, and when
 * they pressed the Install button. Visitors see only the normal install page.
 */
export default function ShareStats() {
  const [user, setUser] = useState<User | null | undefined>(undefined);
  const [links, setLinks] = useState<ShareLink[]>([]);
  const [linksError, setLinksError] = useState<string | null>(null);
  const [linksLoading, setLinksLoading] = useState(true);
  const [selected, setSelected] = useState('');
  const [visits, setVisits] = useState<Visit[]>([]);
  const [visitsError, setVisitsError] = useState<string | null>(null);
  const [visitsLoading, setVisitsLoading] = useState(false);
  const [refreshKey, setRefreshKey] = useState(0);
  const [name, setName] = useState('');
  const [creating, setCreating] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [copied, setCopied] = useState('');
  const [signingOut, setSigningOut] = useState(false);
  const [authIssue, setAuthIssue] = useState(false);
  const anonTried = useRef(false);

  // Every user gets the same Share & stats feature. A signed-in teacher keeps
  // their links on their account. A user with no account gets a private
  // anonymous identity on this browser, so only they can read their stats.
  useEffect(() => {
    const instance = auth;
    if (!instance) {
      setUser(null);
      return;
    }
    let active = true;
    let stop: (() => void) | undefined;
    try {
      stop = onAuthStateChanged(
        instance,
        (next) => {
          if (!active) return;
          if (next || readAccount()) {
            setUser(next);
            return;
          }
          if (anonTried.current) return;
          anonTried.current = true;
          setAuthIssue(false);
          signInAnonymously(instance)
            .then((credential) => {
              if (active) setUser(credential.user);
            })
            .catch(() => {
              if (active) {
                setAuthIssue(true);
                setUser(null);
              }
            });
        },
        () => {
          if (active) setUser(null);
        },
      );
    } catch {
      setUser(null);
    }
    return () => {
      active = false;
      stop?.();
    };
  }, []);

  const loadLinks = useCallback(async (uid: string): Promise<ShareLink[]> => {
    if (!firestore) throw new Error('Cloud is not switched on in this build.');
    const snapshot = await getDocs(
      query(collection(firestore, 'shareLinks'), where('ownerUid', '==', uid)),
    );
    const rows = snapshot.docs.map((entry) => {
      const data = entry.data() as Record<string, unknown>;
      const label = textOf(data.name).trim();
      return { code: entry.id, name: label || 'Share link', createdAt: numOf(data.createdAt) };
    });
    rows.sort((a, b) => b.createdAt - a.createdAt);
    return rows;
  }, []);

  useEffect(() => {
    if (user === undefined) return;
    if (user === null) {
      setLinks([]);
      setSelected('');
      setLinksLoading(false);
      return;
    }
    let active = true;
    setLinksLoading(true);
    loadLinks(user.uid)
      .then((rows) => {
        if (!active) return;
        setLinks(rows);
        setLinksError(null);
        setSelected((current) =>
          current && rows.some((row) => row.code === current) ? current : rows[0]?.code ?? '',
        );
      })
      .catch((error: unknown) => {
        if (!active) return;
        setLinksError(explainCloudError(error));
      })
      .finally(() => {
        if (active) setLinksLoading(false);
      });
    return () => {
      active = false;
    };
  }, [user, loadLinks, refreshKey]);

  // Visits of the selected link, refreshed every 10 seconds while open.
  useEffect(() => {
    const db = firestore;
    if (!selected || !db) {
      setVisits([]);
      return;
    }
    let active = true;
    const load = async (showLoading: boolean) => {
      if (showLoading) setVisitsLoading(true);
      try {
        const snapshot = await getDocs(collection(db, 'shareLinks', selected, 'visits'));
        if (!active) return;
        const rows = snapshot.docs.map((entry) =>
          parseVisit(entry.id, entry.data() as Record<string, unknown>),
        );
        rows.sort((a, b) => b.startedAt - a.startedAt);
        setVisits(rows);
        setVisitsError(null);
      } catch (error) {
        if (active) setVisitsError(explainCloudError(error));
      } finally {
        if (active && showLoading) setVisitsLoading(false);
      }
    };
    void load(true);
    const timer = window.setInterval(() => void load(false), 10000);
    return () => {
      active = false;
      window.clearInterval(timer);
    };
  }, [selected, refreshKey]);

  const totals = useMemo(() => {
    const totalMs = visits.reduce((sum, visit) => sum + visit.durationMs, 0);
    return {
      count: visits.length,
      totalMs,
      averageMs: visits.length ? totalMs / visits.length : 0,
      clicks: visits.reduce((sum, visit) => sum + visit.clicks, 0),
      accepted: visits.reduce((sum, visit) => sum + visit.accepted, 0),
      dismissed: visits.reduce((sum, visit) => sum + visit.dismissed, 0),
      guide: visits.reduce((sum, visit) => sum + visit.guide, 0),
      installed: visits.filter((visit) => visit.installed).length,
    };
  }, [visits]);

  const copyText = async (value: string, key: string) => {
    try {
      if (navigator.clipboard && window.isSecureContext) {
        await navigator.clipboard.writeText(value);
      } else {
        const field = document.createElement('textarea');
        field.value = value;
        field.setAttribute('readonly', '');
        field.style.position = 'fixed';
        field.style.opacity = '0';
        document.body.appendChild(field);
        field.select();
        document.execCommand('copy');
        document.body.removeChild(field);
      }
      setCopied(key);
      window.setTimeout(() => setCopied((current) => (current === key ? '' : current)), 2000);
    } catch {
      // The link is visible and can be copied by hand.
    }
  };

  const shareLink = async (link: ShareLink) => {
    const url = shareLinkFor(link.code);
    if (typeof navigator !== 'undefined' && typeof navigator.share === 'function') {
      try {
        await navigator.share({
          title: 'TuitionBook',
          text: 'Install TuitionBook — for smart teachers.',
          url,
        });
        return;
      } catch {
        // The user closed the share sheet; copy instead.
      }
    }
    await copyText(url, link.code);
  };

  const createLink = async () => {
    if (!firestore || !user || creating) return;
    setCreating(true);
    setFormError(null);
    try {
      const code = makeShareCode(8);
      const label = name.trim().slice(0, 80) || `Link ${links.length + 1}`;
      const createdAt = Date.now();
      await setDoc(doc(firestore, 'shareLinks', code), {
        code,
        ownerUid: user.uid,
        name: label,
        createdAt,
      });
      const link: ShareLink = { code, name: label, createdAt };
      setLinks((current) => [link, ...current]);
      setSelected(code);
      setName('');
    } catch (error) {
      setFormError(explainCloudError(error));
    } finally {
      setCreating(false);
    }
  };

  const signInAgain = async () => {
    setSigningOut(true);
    try {
      if (auth) await firebaseSignOut(auth);
    } catch {
      // Ending the local session is enough to reach the sign-in screen.
    }
    clearAccount();
    window.location.assign('/login');
  };

  const current = links.find((link) => link.code === selected) ?? null;

  return (
    <div>
      <PageHeader
        title="Share & stats"
        description="Share an install link and see how many people open it, how long they stay, and when they press Install."
        actions={
          <Button
            size="sm"
            variant="secondary"
            onClick={() => setRefreshKey((key) => key + 1)}
            disabled={!user}
          >
            <RefreshCw className={clsx('size-3.5', linksLoading || visitsLoading ? 'animate-spin' : '')} aria-hidden />
            Refresh
          </Button>
        }
      />

      {user === undefined ? (
        <div className="h-40 animate-pulse rounded-xl border border-line bg-surface" />
      ) : user === null ? (
        <Card>
          <CardHeader title="Sign in to see your stats" subtitle="Only the account that made a link can read it" />
          <CardBody className="space-y-3 text-[13px] leading-relaxed text-ink-soft">
            <p>
              Share links and their stats belong to your TuitionBook account. Sign in with the same
              account you used to make the link.
            </p>
            {authIssue ? (
              <p role="alert" className="rounded-lg border border-danger/30 bg-danger-soft px-2.5 py-2 text-[12px] leading-snug text-danger">
                Private stats could not start on this browser. Turn on Anonymous sign-in in the
                Firebase console (Authentication → Sign-in method), or sign in again.
              </p>
            ) : null}
            <Button variant="primary" onClick={() => void signInAgain()} disabled={signingOut}>
              {signingOut ? 'Opening sign-in…' : 'Sign in again'}
            </Button>
          </CardBody>
        </Card>
      ) : (
        <div className="space-y-3">
          {/* Create a new link */}
          <Card>
            <CardHeader
              title="Create a share link"
              subtitle="Give each person or group their own link to see separate stats"
            />
            <CardBody className="space-y-3">
              <div className="flex flex-col gap-2.5 sm:flex-row sm:items-end">
                <Field
                  label="Name this link"
                  htmlFor="share-name"
                  hint="For example: For Karim sir, or Facebook group"
                  className="min-w-0 flex-1"
                >
                  <Input
                    id="share-name"
                    value={name}
                    maxLength={80}
                    placeholder="For Karim sir"
                    onChange={(event) => setName(event.target.value)}
                    onKeyDown={(event) => {
                      if (event.key === 'Enter') {
                        event.preventDefault();
                        void createLink();
                      }
                    }}
                  />
                </Field>
                <Button
                  variant="primary"
                  className="h-11 shrink-0"
                  onClick={() => void createLink()}
                  disabled={creating}
                >
                  <Plus className="size-4" aria-hidden />
                  {creating ? 'Creating…' : 'Create link'}
                </Button>
              </div>
              {formError ? (
                <p role="alert" className="rounded-lg border border-danger/30 bg-danger-soft px-2.5 py-2 text-[12px] leading-snug text-danger">
                  {formError}
                </p>
              ) : null}
              <p className="text-[11.5px] leading-relaxed text-muted">
                Visitors see the normal install page and nothing else. A visit stores only time on
                the page, Install-button presses and the browser type. It stores no name, email,
                phone or account of the visitor.
              </p>
            </CardBody>
          </Card>

          {linksError ? (
            <p role="alert" className="rounded-lg border border-danger/30 bg-danger-soft px-3 py-2 text-[12px] leading-snug text-danger">
              {linksError} If you just updated the app, publish the new Firestore rules in the
              Firebase console.
            </p>
          ) : null}

          {/* The links */}
          <Card>
            <CardHeader
              title="Your links"
              subtitle="Pick a link to see its stats below"
              action={<Badge>{links.length}</Badge>}
            />
            <CardBody className="space-y-2">
              {linksLoading && links.length === 0 ? (
                <div className="h-20 animate-pulse rounded-xl border border-line bg-surface" />
              ) : links.length === 0 ? (
                <p className="text-[13px] leading-relaxed text-muted">
                  No share links yet. Type a name above and press “Create link”.
                </p>
              ) : (
                links.map((link) => {
                  const url = shareLinkFor(link.code);
                  const isActive = link.code === selected;
                  return (
                    <div
                      key={link.code}
                      className={clsx(
                        'rounded-xl border p-3 transition-colors',
                        isActive ? 'border-brand/45 bg-brand-soft/50' : 'border-line bg-white/60',
                      )}
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <button
                          type="button"
                          onClick={() => setSelected(link.code)}
                          className="min-w-0 text-left"
                          aria-pressed={isActive}
                        >
                          <p className="truncate text-[13.5px] font-bold text-ink">
                            {link.name}
                            {isActive ? (
                              <span className="ml-2 align-middle text-[10.5px] font-bold uppercase tracking-[0.08em] text-brand">
                                Viewing
                              </span>
                            ) : null}
                          </p>
                          <p className="text-[11px] text-muted">
                            Created {new Date(link.createdAt).toLocaleDateString()}
                          </p>
                        </button>
                        <div className="flex shrink-0 items-center gap-1.5">
                          <Button
                            size="sm"
                            variant="secondary"
                            onClick={() => void copyText(url, link.code)}
                          >
                            {copied === link.code ? (
                              <Check className="size-3.5" aria-hidden />
                            ) : (
                              <Copy className="size-3.5" aria-hidden />
                            )}
                            {copied === link.code ? 'Copied' : 'Copy'}
                          </Button>
                          <Button size="sm" variant="primary" onClick={() => void shareLink(link)}>
                            <Share2 className="size-3.5" aria-hidden />
                            Share
                          </Button>
                        </div>
                      </div>
                      <code className="mt-2 block break-all rounded-lg border border-line bg-neutral-50 px-2.5 py-1.5 text-[11.5px] text-ink-soft">
                        {url}
                      </code>
                    </div>
                  );
                })
              )}
            </CardBody>
          </Card>

          {/* Stats for the selected link */}
          {current ? (
            <>
              <div className="grid grid-cols-2 gap-2.5 lg:grid-cols-4">
                <StatTile
                  icon={<Users className="size-3.5" aria-hidden />}
                  label="People who opened"
                  value={String(totals.count)}
                  hint="One count for each browser tab"
                />
                <StatTile
                  icon={<Timer className="size-3.5" aria-hidden />}
                  label="Average time stayed"
                  value={formatDuration(totals.averageMs)}
                  hint="Time the page was on screen"
                />
                <StatTile
                  icon={<MousePointerClick className="size-3.5" aria-hidden />}
                  label="Install clicks"
                  value={String(totals.clicks)}
                  hint={`${totals.accepted} installed · ${totals.dismissed} closed · ${totals.guide} saw the guide`}
                />
                <StatTile
                  icon={<Download className="size-3.5" aria-hidden />}
                  label="Install completed"
                  value={String(totals.installed)}
                  hint={`Total time stayed: ${formatDuration(totals.totalMs)}`}
                />
              </div>

              <Card>
                <CardHeader
                  title={`Visit log — ${current.name}`}
                  subtitle="Newest first. “Stayed” is the time the page was on screen."
                />
                <CardBody className="space-y-2">
                  {visitsError ? (
                    <p role="alert" className="rounded-lg border border-danger/30 bg-danger-soft px-2.5 py-2 text-[12px] leading-snug text-danger">
                      {visitsError} If you just updated the app, publish the new Firestore rules in
                      the Firebase console.
                    </p>
                  ) : null}
                  {visitsLoading && visits.length === 0 ? (
                    <div className="h-20 animate-pulse rounded-xl border border-line bg-surface" />
                  ) : visits.length === 0 ? (
                    <p className="text-[13px] leading-relaxed text-muted">
                      {visitsError
                        ? 'Stats cannot be loaded right now.'
                        : 'No visits yet. Open the share link on a phone or send it to someone, then press Refresh.'}
                    </p>
                  ) : (
                    visits.slice(0, 50).map((visit) => (
                      <div key={visit.id} className="rounded-xl border border-line bg-white/70 p-3">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="text-[13px] font-bold text-ink">
                            {formatDateTime(visit.startedAt)}
                          </span>
                          {visit.installed ? <Badge tone="green">Installed</Badge> : null}
                          {visit.clicks > 0 ? (
                            <Badge tone="blue" dot>
                              {visit.clicks} Install click{visit.clicks === 1 ? '' : 's'}
                            </Badge>
                          ) : (
                            <Badge>No Install click</Badge>
                          )}
                          <span className="ml-auto text-[12px] font-semibold text-ink-soft">
                            Stayed {formatDuration(visit.durationMs)}
                          </span>
                        </div>
                        {visit.clickTimes.length > 0 ? (
                          <p className="mt-1.5 text-[11.5px] leading-snug text-muted">
                            Clicked at{' '}
                            {visit.clickTimes
                              .map(
                                (ts) =>
                                  `${formatClock(ts)} (after ${formatDuration(Math.max(0, ts - visit.startedAt))})`,
                              )
                              .join(', ')}
                          </p>
                        ) : null}
                        <p className="mt-1 text-[11px] leading-snug text-muted">
                          {[visit.device, visit.browser, visit.platform].filter(Boolean).join(' · ') || 'Unknown device'}
                          {visit.lastSeen ? ` · last active ${formatClock(visit.lastSeen)}` : ''}
                        </p>
                      </div>
                    ))
                  )}
                  {visits.length > 50 ? (
                    <p className="text-[11.5px] text-muted">
                      Showing the latest 50 of {visits.length} visits. The totals above include all
                      visits.
                    </p>
                  ) : null}
                </CardBody>
              </Card>
            </>
          ) : null}
        </div>
      )}
    </div>
  );
}
