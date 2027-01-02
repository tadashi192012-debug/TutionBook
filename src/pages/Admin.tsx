import { useCallback, useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { onAuthStateChanged, signOut as firebaseSignOut, type User } from 'firebase/auth';
import { ArrowLeft, LogOut, RefreshCw } from 'lucide-react';
import clsx from 'clsx';
import { auth } from '../lib/firebase';
import { isAdminEmail } from '../lib/admin';
import { clearAccount } from '../lib/account';
import { asset } from '../lib/assets';
import { Card, CardBody, CardHeader } from '../components/ui/Card';

/**
 * Owner analytics dashboard.
 *
 * Shows website visits (never the installed app), new visitors, unique
 * visitors, clicks on "Install for free", clicks on "Use in browser", and the
 * list of visitors and teachers saved in Firestore. Only the owner email can
 * open it; Firestore rules enforce the same check on the data.
 */

interface Counts {
  visits: number;
  newVisitors: number;
  uniqueVisitors: number;
  installClicks: number;
  browserClicks: number;
  teachers: number;
}

interface VisitorRow {
  id: string;
  firstSeen: number;
  lastSeen: number;
  visits: number;
  os: string;
  browser: string;
  device: string;
  lang: string;
  screen: string;
  path: string;
  referrer: string;
  newVisitor: boolean;
}

interface TeacherRow {
  id: string;
  name: string;
  email: string;
  institute: string;
  phone: string;
  altPhone: string;
  classes: string[];
  classCount: number;
  source: string;
  createdAt: number;
  lastSeen: number;
  os: string;
  browser: string;
  device: string;
}

interface EventRow {
  id: string;
  type: string;
  ts: number;
  visitorId: string;
  source: string;
  path: string;
  os: string;
  browser: string;
  device: string;
}

interface DashboardData {
  counts: Counts;
  visitors: VisitorRow[];
  teachers: TeacherRow[];
  events: EventRow[];
}

function text(value: unknown): string {
  return typeof value === 'string' ? value : '';
}

function number(value: unknown): number {
  return typeof value === 'number' && Number.isFinite(value) ? value : 0;
}

function formatTime(ts: number): string {
  if (!ts) return '—';
  try {
    return new Date(ts).toLocaleString('en-GB', {
      timeZone: 'Asia/Dhaka',
      day: '2-digit',
      month: 'short',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    });
  } catch {
    return new Date(ts).toLocaleString();
  }
}

function shortId(id: string): string {
  return id ? id.slice(0, 8) : '—';
}

function platform(row: { os: string; browser: string; device: string }): string {
  return [row.device, row.os, row.browser]
    .filter((part) => part && part !== 'other')
    .join(' · ') || '—';
}

const EVENT_LABEL: Record<string, string> = {
  visit: 'Visit',
  install_click: 'Install for free',
  browser_click: 'Use in browser',
};

async function loadDashboard(): Promise<DashboardData> {
  const [{ firestore }, m] = await Promise.all([
    import('../lib/firestore'),
    import('firebase/firestore'),
  ]);
  if (!firestore) throw new Error('Firebase is not set up in this build.');
  const { collection, query, where, orderBy, limit, getDocs, getCountFromServer } = m;

  const events = collection(firestore, 'analytics_events');
  const visitorsCol = collection(firestore, 'visitors');
  const teachersCol = collection(firestore, 'teachers');

  const [
    visits,
    newVisitors,
    installClicks,
    browserClicks,
    uniqueVisitors,
    teachers,
    visitorSnap,
    teacherSnap,
    eventSnap,
  ] = await Promise.all([
    getCountFromServer(query(events, where('type', '==', 'visit'))),
    getCountFromServer(
      query(events, where('type', '==', 'visit'), where('newVisitor', '==', true)),
    ),
    getCountFromServer(query(events, where('type', '==', 'install_click'))),
    getCountFromServer(query(events, where('type', '==', 'browser_click'))),
    getCountFromServer(visitorsCol),
    getCountFromServer(teachersCol),
    getDocs(query(visitorsCol, orderBy('lastSeen', 'desc'), limit(200))),
    getDocs(query(teachersCol, orderBy('lastSeen', 'desc'), limit(200))),
    getDocs(query(events, orderBy('ts', 'desc'), limit(100))),
  ]);

  return {
    counts: {
      visits: visits.data().count,
      newVisitors: newVisitors.data().count,
      installClicks: installClicks.data().count,
      browserClicks: browserClicks.data().count,
      uniqueVisitors: uniqueVisitors.data().count,
      teachers: teachers.data().count,
    },
    visitors: visitorSnap.docs.map((doc) => {
      const v = doc.data() as Record<string, unknown>;
      return {
        id: doc.id,
        firstSeen: number(v.firstSeen),
        lastSeen: number(v.lastSeen),
        visits: number(v.visits),
        os: text(v.os),
        browser: text(v.browser),
        device: text(v.device),
        lang: text(v.lang),
        screen: text(v.screen),
        path: text(v.path),
        referrer: text(v.referrer),
        newVisitor: v.newVisitor === true,
      };
    }),
    teachers: teacherSnap.docs.map((doc) => {
      const t = doc.data() as Record<string, unknown>;
      const classes = Array.isArray(t.classes)
        ? t.classes.filter((item): item is string => typeof item === 'string')
        : [];
      return {
        id: doc.id,
        name: text(t.name),
        email: text(t.email),
        institute: text(t.institute),
        phone: text(t.phone),
        altPhone: text(t.altPhone),
        classes,
        classCount: number(t.classCount) || classes.length,
        source: text(t.source),
        createdAt: number(t.createdAt),
        lastSeen: number(t.lastSeen),
        os: text(t.os),
        browser: text(t.browser),
        device: text(t.device),
      };
    }),
    events: eventSnap.docs.map((doc) => {
      const e = doc.data() as Record<string, unknown>;
      return {
        id: doc.id,
        type: text(e.type),
        ts: number(e.ts),
        visitorId: text(e.visitorId),
        source: text(e.source),
        path: text(e.path),
        os: text(e.os),
        browser: text(e.browser),
        device: text(e.device),
      };
    }),
  };
}

function explainLoadError(error: unknown): string {
  const code = (error as { code?: string } | null)?.code ?? '';
  if (code === 'permission-denied') {
    return 'Firestore refused this read. Publish the new firestore.rules and use the owner email.';
  }
  if (code === 'unavailable' || code === 'deadline-exceeded') {
    return 'No internet right now. Check the connection and press Refresh.';
  }
  if (code === 'failed-precondition' || code === 'not-found') {
    return 'Firestore is not ready for these collections yet. Enable Firestore in the Firebase console.';
  }
  return error instanceof Error ? error.message : 'Could not load analytics.';
}

export default function Admin() {
  const navigate = useNavigate();
  const [user, setUser] = useState<User | null | undefined>(undefined);
  const [data, setData] = useState<DashboardData | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [signedOut, setSignedOut] = useState(false);

  useEffect(() => {
    if (!auth) {
      setUser(null);
      return;
    }
    const stop = onAuthStateChanged(auth, (next) => setUser(next));
    return () => stop();
  }, []);

  const allowed = Boolean(user && isAdminEmail(user.email));

  const refresh = useCallback(async () => {
    if (!allowed) return;
    setLoading(true);
    setError(null);
    try {
      setData(await loadDashboard());
    } catch (loadError) {
      setError(explainLoadError(loadError));
    } finally {
      setLoading(false);
    }
  }, [allowed]);

  useEffect(() => {
    if (allowed) void refresh();
  }, [allowed, refresh]);

  const signOut = async () => {
    setSignedOut(true);
    try {
      if (auth) await firebaseSignOut(auth);
    } catch {
      // The local note is cleared anyway.
    }
    clearAccount();
    navigate('/', { replace: true });
  };

  if (user === undefined) {
    return <div className="min-h-screen bg-canvas" aria-hidden />;
  }

  if (!user) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-canvas px-5">
        <Card className="w-full max-w-md">
          <CardHeader title="Owner analytics" subtitle="Only the owner account can open this page" />
          <CardBody className="space-y-3 text-[13px] leading-relaxed text-muted">
            <p>Sign in with the owner email on the sign-in page to see the analytics dashboard.</p>
            <Link
              to="/login"
              className="tap flex h-11 w-full items-center justify-center rounded-full border border-brand/45 bg-brand text-[13.5px] font-semibold text-[#04231b]"
            >
              Go to sign in
            </Link>
          </CardBody>
        </Card>
      </div>
    );
  }

  if (!allowed) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-canvas px-5">
        <Card className="w-full max-w-md">
          <CardHeader title="Owner analytics" subtitle="This account is not the owner" />
          <CardBody className="space-y-3 text-[13px] leading-relaxed text-muted">
            <p>
              The account {user.email || 'signed in'} does not have access to the analytics
              dashboard.
            </p>
            <Link
              to="/app"
              className="tap flex h-11 w-full items-center justify-center rounded-full border border-line bg-surface text-[13.5px] font-semibold text-ink-soft"
            >
              Open the app
            </Link>
          </CardBody>
        </Card>
      </div>
    );
  }

  const counts = data?.counts;

  return (
    <div className="min-h-screen bg-canvas text-ink">
      <div className="mx-auto w-full max-w-[1180px] px-3 pb-16 pt-4 sm:px-5 md:px-8">
        <header className="mb-5 flex flex-wrap items-center justify-between gap-3">
          <div className="flex min-w-0 items-center gap-2.5">
            <img src={asset('/logo-topbar.webp')} alt="TuitionMark" className="h-8 w-auto shrink-0" />
            <div className="min-w-0 leading-tight">
              <p className="text-[10.5px] font-bold uppercase tracking-[0.16em] text-brand">
                Owner dashboard
              </p>
              <h1 className="font-display text-[22px] font-semibold tracking-[-0.01em] text-ink">
                Analytics
              </h1>
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => void refresh()}
              disabled={loading}
              className="tap inline-flex h-10 items-center gap-1.5 rounded-full border border-brand/40 bg-brand px-4 text-[12.5px] font-semibold text-[#04231b] hover:bg-brand-dark disabled:opacity-70"
            >
              <RefreshCw className={clsx('size-3.5', loading && 'animate-spin')} aria-hidden />
              {loading ? 'Loading…' : 'Refresh'}
            </button>
            <Link
              to="/app"
              className="tap inline-flex h-10 items-center gap-1.5 rounded-full border border-line bg-surface px-4 text-[12.5px] font-semibold text-ink-soft hover:border-brand/40 hover:text-brand"
            >
              <ArrowLeft className="size-3.5" aria-hidden />
              Open app
            </Link>
            <button
              type="button"
              onClick={() => void signOut()}
              disabled={signedOut}
              className="tap inline-flex h-10 items-center gap-1.5 rounded-full border border-line bg-surface px-4 text-[12.5px] font-semibold text-ink-soft hover:border-danger/40 hover:text-danger disabled:opacity-70"
            >
              <LogOut className="size-3.5" aria-hidden />
              Sign out
            </button>
          </div>
        </header>

        <p className="mb-4 text-[12px] text-muted">
          Signed in as <span className="font-semibold text-ink-soft">{user.email}</span>
        </p>

        {error ? (
          <div
            role="alert"
            className="mb-4 rounded-xl border border-danger/30 bg-danger-soft px-3.5 py-2.5 text-[12.5px] leading-snug text-danger"
          >
            {error}
          </div>
        ) : null}

        <section className="grid grid-cols-2 gap-2.5 md:grid-cols-3 lg:grid-cols-6">
          <StatCard label="Website visits" value={counts?.visits} hint="Every page load on the website" />
          <StatCard label="New visitors" value={counts?.newVisitors} hint="First visit ever" />
          <StatCard label="Unique visitors" value={counts?.uniqueVisitors} hint="Browsers seen" />
          <StatCard
            label="Install for free clicks"
            value={counts?.installClicks}
            hint="Every button press"
          />
          <StatCard
            label="Use in browser clicks"
            value={counts?.browserClicks}
            hint="Every button press"
          />
          <StatCard label="Teachers" value={counts?.teachers} hint="Accounts saved" />
        </section>

        <div className="mt-4 space-y-4">
          <Card>
            <CardHeader
              title="Visitors"
              subtitle="Website only — the installed app is not counted"
              action={<span className="text-[11.5px] text-muted">{data?.visitors.length ?? 0} shown</span>}
            />
            <div className="overflow-x-auto">
              <table className="w-full min-w-[880px] border-collapse text-left text-[12px]">
                <thead>
                  <tr className="border-b border-line text-[10.5px] font-bold uppercase tracking-[0.08em] text-muted">
                    <Th>Visitor</Th>
                    <Th>Type</Th>
                    <Th>First seen</Th>
                    <Th>Last seen</Th>
                    <Th>Visits</Th>
                    <Th>Device</Th>
                    <Th>Screen</Th>
                    <Th>Language</Th>
                    <Th>Landed on</Th>
                    <Th>From</Th>
                  </tr>
                </thead>
                <tbody>
                  {(data?.visitors ?? []).map((row) => (
                    <tr key={row.id} className="border-b border-line/70 align-top">
                      <Td mono>{shortId(row.id)}</Td>
                      <Td>
                        <span
                          className={clsx(
                            'inline-flex rounded-md border px-1.5 py-0.5 text-[10.5px] font-semibold',
                            row.newVisitor
                              ? 'border-success/25 bg-success-soft text-success'
                              : 'border-neutral-200 bg-neutral-100 text-ink-soft',
                          )}
                        >
                          {row.newVisitor ? 'New' : 'Returning'}
                        </span>
                      </Td>
                      <Td>{formatTime(row.firstSeen)}</Td>
                      <Td>{formatTime(row.lastSeen)}</Td>
                      <Td mono>{row.visits}</Td>
                      <Td>{platform(row)}</Td>
                      <Td mono>{row.screen || '—'}</Td>
                      <Td>{row.lang || '—'}</Td>
                      <Td mono>{row.path || '—'}</Td>
                      <Td className="max-w-[220px] truncate" >
                        {row.referrer ? row.referrer : 'Direct'}
                      </Td>
                    </tr>
                  ))}
                  {data && data.visitors.length === 0 ? (
                    <tr>
                      <td colSpan={10} className="px-4 py-6 text-center text-[12.5px] text-muted">
                        No website visitors recorded yet.
                      </td>
                    </tr>
                  ) : null}
                </tbody>
              </table>
            </div>
          </Card>

          <Card>
            <CardHeader
              title="Teachers"
              subtitle="Details saved to Firebase when a teacher signs up, signs in or saves the profile"
              action={<span className="text-[11.5px] text-muted">{data?.teachers.length ?? 0} shown</span>}
            />
            <div className="overflow-x-auto">
              <table className="w-full min-w-[980px] border-collapse text-left text-[12px]">
                <thead>
                  <tr className="border-b border-line text-[10.5px] font-bold uppercase tracking-[0.08em] text-muted">
                    <Th>Name</Th>
                    <Th>Email</Th>
                    <Th>Coaching</Th>
                    <Th>Phone</Th>
                    <Th>Alt phone</Th>
                    <Th>Classes</Th>
                    <Th>Joined</Th>
                    <Th>Last seen</Th>
                    <Th>Device</Th>
                    <Th>How</Th>
                  </tr>
                </thead>
                <tbody>
                  {(data?.teachers ?? []).map((row) => (
                    <tr key={row.id} className="border-b border-line/70 align-top">
                      <Td>{row.name || '—'}</Td>
                      <Td mono>{row.email || '—'}</Td>
                      <Td>{row.institute || '—'}</Td>
                      <Td mono>{row.phone || '—'}</Td>
                      <Td mono>{row.altPhone || '—'}</Td>
                      <Td className="max-w-[240px]">
                        {row.classCount > 0 ? (
                          <span title={row.classes.join(', ')}>
                            {row.classCount}
                            {row.classes.length > 0 ? ` · ${row.classes.join(', ')}` : ''}
                          </span>
                        ) : (
                          '—'
                        )}
                      </Td>
                      <Td>{formatTime(row.createdAt)}</Td>
                      <Td>{formatTime(row.lastSeen)}</Td>
                      <Td>{platform(row)}</Td>
                      <Td>{row.source || '—'}</Td>
                    </tr>
                  ))}
                  {data && data.teachers.length === 0 ? (
                    <tr>
                      <td colSpan={10} className="px-4 py-6 text-center text-[12.5px] text-muted">
                        No teachers saved yet.
                      </td>
                    </tr>
                  ) : null}
                </tbody>
              </table>
            </div>
          </Card>

          <Card>
            <CardHeader
              title="Recent activity"
              subtitle="Last 100 website events"
              action={<span className="text-[11.5px] text-muted">{data?.events.length ?? 0} shown</span>}
            />
            <div className="overflow-x-auto">
              <table className="w-full min-w-[640px] border-collapse text-left text-[12px]">
                <thead>
                  <tr className="border-b border-line text-[10.5px] font-bold uppercase tracking-[0.08em] text-muted">
                    <Th>Time</Th>
                    <Th>Event</Th>
                    <Th>Visitor</Th>
                    <Th>Button / page</Th>
                    <Th>Device</Th>
                  </tr>
                </thead>
                <tbody>
                  {(data?.events ?? []).map((row) => (
                    <tr key={row.id} className="border-b border-line/70 align-top">
                      <Td>{formatTime(row.ts)}</Td>
                      <Td>{EVENT_LABEL[row.type] ?? row.type}</Td>
                      <Td mono>{shortId(row.visitorId)}</Td>
                      <Td mono>{row.source ? `${row.source} · ${row.path || '/'}` : row.path || '/'}</Td>
                      <Td>{platform(row)}</Td>
                    </tr>
                  ))}
                  {data && data.events.length === 0 ? (
                    <tr>
                      <td colSpan={5} className="px-4 py-6 text-center text-[12.5px] text-muted">
                        No events recorded yet.
                      </td>
                    </tr>
                  ) : null}
                </tbody>
              </table>
            </div>
          </Card>
        </div>

        {!data && loading ? (
          <p className="mt-6 text-center text-[12.5px] text-muted">Loading analytics…</p>
        ) : null}
      </div>
    </div>
  );
}

function StatCard({
  label,
  value,
  hint,
}: {
  label: string;
  value: number | undefined;
  hint: string;
}) {
  return (
    <div className="rounded-2xl border border-line bg-surface px-3.5 py-3 card-shadow">
      <p className="text-[10.5px] font-bold uppercase tracking-[0.1em] text-muted">{label}</p>
      <p className="num mt-1 text-[26px] font-bold leading-none text-ink">
        {value === undefined ? '—' : value.toLocaleString('en-US')}
      </p>
      <p className="mt-1.5 text-[11px] leading-snug text-muted">{hint}</p>
    </div>
  );
}

function Th({ children }: { children: React.ReactNode }) {
  return <th className="whitespace-nowrap px-3 py-2.5 font-bold">{children}</th>;
}

function Td({
  children,
  className,
  mono,
}: {
  children: React.ReactNode;
  className?: string;
  mono?: boolean;
}) {
  return (
    <td
      className={clsx(
        'px-3 py-2.5 text-ink-soft',
        mono && 'num whitespace-nowrap font-medium',
        className,
      )}
    >
      {children}
    </td>
  );
}
