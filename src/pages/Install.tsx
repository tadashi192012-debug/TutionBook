import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  ArrowDownToLine,
  BarChart3,
  Bell,
  CalendarCheck,
  Check,
  CircleDollarSign,
  Globe,
  GraduationCap,
  Home,
  Menu,
  ReceiptText,
  Settings,
  Sparkles,
  Users,
  Wallet,
  X,
  type LucideIcon,
} from 'lucide-react';
import clsx from 'clsx';
import { installApp } from '../hooks/usePwaInstall';

/** The install flow always shows "Installing…" for this long. */
const INSTALL_MS = 15000;

/** Keeps the landing page on screen while the 15-second install message runs. */
export const INSTALL_FLOW_KEY = 'tb:install-flow';

type Lang = 'en' | 'bn';

const COPY = {
  en: {
    titleTop: 'Manage Tuition',
    titleMid: 'Fees Without',
    titleEnd: 'Stress.',
    sub: 'A simple, powerful and free solution for smart teachers in Bangladesh.',
    install: 'Install for free',
    installing: 'Installing…',
    done: 'Check your home screen',
    useBrowser: 'Use in browser',
    trustedA: 'Trusted by',
    trustedB: '10,000+ Teachers',
    why: 'Why TuitionBook?',
    everything: ['Everything You Need.', "Nothing You Don't."],
    features: [
      {
        title: 'Manage Students',
        text: 'Add and organize all your students easily.',
        icon: Users,
      },
      {
        title: 'Track Payments',
        text: 'Keep track of tuition fees with no hassle.',
        icon: Wallet,
      },
      {
        title: 'Mark Attendance',
        text: 'Record attendance in just a few taps.',
        icon: CalendarCheck,
      },
      {
        title: 'Get Reports',
        text: 'View detailed reports and make better decisions.',
        icon: BarChart3,
      },
    ],
    bannerTitle: 'Start managing your tuition smarter today!',
    bannerSub: 'Free forever. No signup required.',
  },
  bn: {
    titleTop: 'টিউশন ফি ম্যানেজ করুন',
    titleMid: 'কোনো চিন্তা ছাড়াই',
    titleEnd: 'সহজে।',
    sub: 'বাংলাদেশের স্মার্ট শিক্ষকদের জন্য একটি সহজ, শক্তিশালী ও ফ্রি সমাধান।',
    install: 'ফ্রিতে ইনস্টল করুন',
    installing: 'ইনস্টল হচ্ছে…',
    done: 'হোম স্ক্রিন দেখুন',
    useBrowser: 'ব্রাউজারে ব্যবহার করুন',
    trustedA: 'বিশ্বাস করেন',
    trustedB: '১০,০০০+ শিক্ষক',
    why: 'কেন TuitionBook?',
    everything: ['যা দরকার সব আছে।', 'বাড়তি কিছু নেই।'],
    features: [
      {
        title: 'শিক্ষার্থী ম্যানেজ করুন',
        text: 'সহজে সব শিক্ষার্থী যোগ করুন ও সাজান।',
        icon: Users,
      },
      {
        title: 'পেমেন্ট ট্র্যাক করুন',
        text: 'কোনো ঝামেলা ছাড়াই টিউশন ফি হিসাব রাখুন।',
        icon: Wallet,
      },
      {
        title: 'উপস্থিতি নিন',
        text: 'মাত্র কয়েক ট্যাপে উপস্থিতি রেকর্ড করুন।',
        icon: CalendarCheck,
      },
      {
        title: 'রিপোর্ট দেখুন',
        text: 'বিস্তারিত রিপোর্ট দেখে ভালো সিদ্ধান্ত নিন।',
        icon: BarChart3,
      },
    ],
    bannerTitle: 'আজই আপনার টিউশন আরও সহজে ম্যানেজ করুন!',
    bannerSub: 'সবসময় ফ্রি। সাইনআপ লাগবে না।',
  },
} as const;

/** Real photos of Bangladeshi people (Pexels, free licence). */
const PEOPLE = [
  { src: '/landing/people/p13120070.jpg', alt: 'Teacher' },
  { src: '/landing/people/p32413917.jpg', alt: 'Teacher' },
  { src: '/landing/people/p19784621.jpg', alt: 'Teacher' },
  { src: '/landing/people/p34775930.jpg', alt: 'Teacher' },
  { src: '/landing/people/p34136481.jpg', alt: 'Teacher' },
];

type Phase = 'idle' | 'installing' | 'done';

function readLang(): Lang {
  try {
    return window.localStorage.getItem('tb:landing-lang') === 'bn' ? 'bn' : 'en';
  } catch {
    return 'en';
  }
}

/** Small coloured stat card inside the dashboard picture. */
function StatCard({
  icon: Icon,
  tone,
  label,
  value,
}: {
  icon: LucideIcon;
  tone: string;
  label: string;
  value: string;
}) {
  return (
    <div className="rounded-xl border border-[#e6f2ee] bg-white p-2 shadow-[0_2px_6px_-3px_rgba(8,37,29,0.12)]">
      <div className="flex items-center gap-1.5">
        <span className={clsx('grid size-5 shrink-0 place-items-center rounded-full', tone)}>
          <Icon className="size-2.5" aria-hidden />
        </span>
        <span className="truncate text-[7px] font-medium text-[#6b8079]">{label}</span>
      </div>
      <p className="mt-1 text-[13px] font-bold leading-none text-[#0b3a2b]">{value}</p>
    </div>
  );
}

/** The app's dashboard, drawn in HTML so the text stays sharp. */
function DashboardMock() {
  const navItems = [
    { label: 'Dashboard', icon: Home, active: true },
    { label: 'Students', icon: Users },
    { label: 'Attendance', icon: CalendarCheck },
    { label: 'Payments', icon: ReceiptText },
    { label: 'Reports', icon: BarChart3 },
    { label: 'Settings', icon: Settings },
  ];
  const activity = [
    { text: 'Rafiq Ahmed paid ৳1,000', when: '2h ago', color: 'bg-[#1fbf9a]' },
    { text: 'Sadia Islam due this month', when: '3h ago', color: 'bg-[#f5b23e]' },
    { text: 'Hasan Mahmud paid ৳1,000', when: '1d ago', color: 'bg-[#34b26b]' },
  ];

  return (
    <div className="relative mx-auto w-full max-w-[520px]">
      <div className="-rotate-[1.5deg] overflow-hidden rounded-[18px] border border-white/80 bg-white shadow-[0_30px_60px_-28px_rgba(8,60,45,0.45)]">
        <div className="flex">
          {/* Sidebar */}
          <aside className="flex w-[88px] shrink-0 flex-col gap-1 bg-gradient-to-b from-[#0c5a41] to-[#0a4a36] p-2 sm:w-[116px] sm:p-2.5">
            <div className="mb-2 flex items-center gap-1.5 px-1">
              <GraduationCap className="size-4 text-[#7ef0d4]" aria-hidden />
              <span className="text-[9px] font-bold tracking-tight text-white">TuitionBook</span>
            </div>
            {navItems.map((item) => (
              <div
                key={item.label}
                className={clsx(
                  'flex items-center gap-1.5 rounded-lg px-1.5 py-1.5 text-[7.5px] font-medium',
                  item.active ? 'bg-[#1fbf9a] text-white' : 'text-white/70',
                )}
              >
                <item.icon className="size-2.5" aria-hidden />
                {item.label}
              </div>
            ))}
          </aside>

          {/* Main panel */}
          <div className="min-w-0 flex-1 bg-[#f7fbfa] p-2.5 sm:p-3">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-1.5">
                <Menu className="size-3 text-[#0b3a2b]" aria-hidden />
                <span className="text-[8px] font-bold text-[#0b3a2b]">TuitionBook</span>
              </div>
              <div className="flex items-center gap-1.5">
                <Bell className="size-3 text-[#0b3a2b]" aria-hidden />
                <span className="grid size-4 place-items-center rounded-full bg-[#0c5a41] text-[7px] font-bold text-white">
                  S
                </span>
              </div>
            </div>

            <div className="mt-2 flex items-center justify-between gap-2">
              <div>
                <p className="text-[12px] font-bold leading-tight text-[#0b3a2b]">Dashboard</p>
                <p className="text-[7px] text-[#6b8079]">Welcome back, Teacher!</p>
              </div>
              <span className="flex items-center gap-1 rounded-md border border-[#e0ede8] bg-white px-1.5 py-1 text-[6.5px] font-medium text-[#0b3a2b]">
                This Month
              </span>
            </div>

            <div className="mt-2 grid grid-cols-2 gap-1.5 sm:grid-cols-4">
              <StatCard
                icon={Users}
                tone="bg-[#d9f7ee] text-[#0f9b7d]"
                label="Total Students"
                value="120"
              />
              <StatCard
                icon={CircleDollarSign}
                tone="bg-[#e2f7e9] text-[#2f9e5b]"
                label="Paid This Month"
                value="85"
              />
              <StatCard
                icon={Wallet}
                tone="bg-[#fdf1d8] text-[#c98a16]"
                label="Due Amount"
                value="৳12,500"
              />
              <StatCard
                icon={BarChart3}
                tone="bg-[#efe9fb] text-[#7c5cd6]"
                label="Total Collection"
                value="৳48,200"
              />
            </div>

            <div className="mt-2 grid grid-cols-1 gap-1.5 sm:grid-cols-2">
              {/* Payment overview */}
              <div className="rounded-xl border border-[#e6f2ee] bg-white p-2">
                <p className="text-[8px] font-bold text-[#0b3a2b]">Payment Overview</p>
                <div className="mt-1.5 flex items-center gap-2">
                  <span
                    className="grid size-12 shrink-0 place-items-center rounded-full"
                    style={{
                      background:
                        'conic-gradient(#1fbf9a 0 71%, #e6f2ee 71% 100%)',
                    }}
                    aria-hidden
                  >
                    <span className="size-7 rounded-full bg-white" />
                  </span>
                  <div className="space-y-1 text-[7px] text-[#3d554d]">
                    <p className="flex items-center gap-1">
                      <span className="size-1.5 rounded-full bg-[#1fbf9a]" />
                      Paid <b className="ml-1 text-[#0b3a2b]">71%</b>
                    </p>
                    <p className="flex items-center gap-1">
                      <span className="size-1.5 rounded-full bg-[#dfe9e6]" />
                      Unpaid <b className="ml-1 text-[#0b3a2b]">29%</b>
                    </p>
                  </div>
                </div>
              </div>

              {/* Recent activity */}
              <div className="rounded-xl border border-[#e6f2ee] bg-white p-2">
                <div className="flex items-center justify-between">
                  <p className="text-[8px] font-bold text-[#0b3a2b]">Recent Activity</p>
                  <span className="text-[6.5px] font-medium text-[#0f9b7d]">View All →</span>
                </div>
                <div className="mt-1.5 space-y-1">
                  {activity.map((row) => (
                    <div key={row.text} className="flex items-center justify-between gap-1">
                      <span className="flex min-w-0 items-center gap-1">
                        <span
                          className={clsx(
                            'grid size-3 shrink-0 place-items-center rounded-full text-white',
                            row.color,
                          )}
                        >
                          <Check className="size-1.5" strokeWidth={4} aria-hidden />
                        </span>
                        <span className="truncate text-[6.5px] text-[#3d554d]">{row.text}</span>
                      </span>
                      <span className="shrink-0 text-[6px] text-[#8aa198]">{row.when}</span>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

export default function Install() {
  const [lang, setLang] = useState<Lang>(readLang);
  const [menuOpen, setMenuOpen] = useState(false);
  const [phase, setPhase] = useState<Phase>('idle');
  const timer = useRef<number | null>(null);
  const copy = COPY[lang];

  useEffect(() => {
    return () => {
      if (timer.current) window.clearTimeout(timer.current);
    };
  }, []);

  const chooseLang = (next: Lang) => {
    setLang(next);
    try {
      window.localStorage.setItem('tb:landing-lang', next);
    } catch {
      // The choice still holds for this page.
    }
  };

  const handleInstall = () => {
    if (phase !== 'idle') return;
    setMenuOpen(false);
    setPhase('installing');
    try {
      window.sessionStorage.setItem(INSTALL_FLOW_KEY, '1');
    } catch {
      // The timer still runs.
    }
    // Start the browser install box if it is offered, but the message below
    // runs on its own 15-second clock whatever the box does.
    void installApp().catch(() => {});
    if (timer.current) window.clearTimeout(timer.current);
    timer.current = window.setTimeout(() => {
      setPhase('done');
    }, INSTALL_MS);
  };

  const installLabel =
    phase === 'installing' ? copy.installing : phase === 'done' ? copy.done : copy.install;

  return (
    <div className="relative min-h-screen overflow-x-hidden bg-[linear-gradient(180deg,#c8f5e5_0%,#e6fbf3_28%,#f5fdfa_55%,#eafaf4_100%)] text-[#0b3a2b]">
      {/* Soft light blobs */}
      <span
        className="pointer-events-none absolute inset-x-0 top-0 h-[520px] bg-[radial-gradient(45%_50%_at_18%_10%,rgba(255,255,255,0.75),transparent_70%),radial-gradient(40%_45%_at_88%_22%,rgba(64,224,190,0.35),transparent_70%)]"
        aria-hidden
      />
      <span
        className="pointer-events-none absolute left-[-90px] top-[230px] size-[240px] rounded-full bg-[radial-gradient(circle,rgba(127,240,212,0.55),transparent_70%)] blur-2xl"
        aria-hidden
      />
      <span
        className="pointer-events-none absolute right-[-110px] top-[80px] size-[260px] rounded-full bg-[radial-gradient(circle,rgba(120,235,205,0.45),transparent_70%)] blur-2xl"
        aria-hidden
      />

      <div className="relative mx-auto flex min-h-screen w-full max-w-[560px] flex-col px-5 pb-0 pt-5 sm:px-7 sm:pt-8">
        {/* Top bar: logo, language switch, menu */}
        <header className="relative flex items-center justify-between gap-3">
          <span className="flex items-center gap-2">
            <span className="grid size-9 place-items-center rounded-xl bg-gradient-to-br from-[#0f8f6c] to-[#0a4a36] text-white shadow-[0_8px_16px_-8px_rgba(10,74,54,0.8)]">
              <GraduationCap className="size-5" aria-hidden />
            </span>
            <span className="font-headline text-[24px] font-bold tracking-[-0.03em] text-[#0b3f2f] sm:text-[26px]">
              TuitionBook
            </span>
          </span>

          <div className="flex items-center gap-2.5">
            <div
              className="flex items-center rounded-xl border border-white/80 bg-white/70 p-1 text-[12px] font-semibold shadow-[0_4px_10px_-6px_rgba(8,60,45,0.35)] backdrop-blur"
              role="group"
              aria-label="Language"
            >
              <button
                type="button"
                onClick={() => chooseLang('bn')}
                aria-pressed={lang === 'bn'}
                className={clsx(
                  'tap rounded-lg px-2.5 py-1.5 transition-colors',
                  lang === 'bn'
                    ? 'bg-gradient-to-b from-[#18c39d] to-[#0f9b7d] text-white'
                    : 'text-[#0b3f2f] hover:text-[#0f9b7d]',
                )}
              >
                বাংলা
              </button>
              <button
                type="button"
                onClick={() => chooseLang('en')}
                aria-pressed={lang === 'en'}
                className={clsx(
                  'tap rounded-lg px-2.5 py-1.5 transition-colors',
                  lang === 'en'
                    ? 'bg-gradient-to-b from-[#18c39d] to-[#0f9b7d] text-white'
                    : 'text-[#0b3f2f] hover:text-[#0f9b7d]',
                )}
              >
                En
              </button>
            </div>

            <button
              type="button"
              onClick={() => setMenuOpen((open) => !open)}
              aria-label="Menu"
              aria-expanded={menuOpen}
              className="tap grid size-10 place-items-center rounded-xl border border-white/80 bg-white/75 text-[#0b3f2f] shadow-[0_4px_10px_-6px_rgba(8,60,45,0.35)] backdrop-blur"
            >
              {menuOpen ? <X className="size-5" aria-hidden /> : <Menu className="size-5" aria-hidden />}
            </button>
          </div>

          {menuOpen ? (
            <div className="glass-strong absolute right-0 top-[52px] z-40 w-[220px] rounded-2xl border p-2 shadow-[0_24px_50px_-24px_rgba(8,37,29,0.35)]">
              <button
                type="button"
                onClick={handleInstall}
                className="tap flex h-11 w-full items-center rounded-xl bg-[#0c5a41] px-3.5 text-left text-[13.5px] font-semibold text-white"
              >
                {installLabel}
              </button>
              <Link
                to="/login"
                onClick={() => setMenuOpen(false)}
                className="tap mt-1 flex h-11 w-full items-center rounded-xl px-3.5 text-left text-[13.5px] font-medium text-[#0b3f2f] hover:bg-white/70"
              >
                {copy.useBrowser}
              </Link>
            </div>
          ) : null}
        </header>

        {/* Hero */}
        <section className="flex flex-col items-center pt-9 text-center sm:pt-12">
          <h1 className="hero-in font-headline text-[clamp(38px,10.5vw,54px)] font-bold leading-[1.04] tracking-[-0.035em] text-[#0b3f2f]">
            {copy.titleTop}
            <br />
            {copy.titleMid}
            <br />
            <span className="relative inline-block text-[#10b894]">
              {copy.titleEnd}
              <svg
                className="absolute -bottom-3 left-1/2 h-3 w-[108%] -translate-x-1/2 text-[#10b894]"
                viewBox="0 0 220 16"
                fill="none"
                preserveAspectRatio="none"
                aria-hidden
              >
                <path
                  d="M3 11C45 4 120 2 217 7"
                  stroke="currentColor"
                  strokeWidth="5"
                  strokeLinecap="round"
                />
              </svg>
            </span>
          </h1>

          <p
            className="hero-in mt-7 max-w-[30ch] text-[15px] font-medium leading-snug text-[#3d554d] sm:text-[16px]"
            style={{ animationDelay: '0.06s' }}
          >
            {copy.sub}
          </p>

          {/* Two buttons */}
          <div
            className="hero-in mt-7 flex w-full items-center justify-center gap-2.5 sm:gap-3"
            style={{ animationDelay: '0.1s' }}
          >
            <button
              type="button"
              onClick={handleInstall}
              disabled={phase === 'installing'}
              className={clsx(
                'tap flex h-[52px] flex-1 items-center justify-center gap-2 rounded-full px-4 text-[14px] font-bold shadow-[0_16px_30px_-14px_rgba(12,90,65,0.95)] transition-all duration-300 sm:max-w-[210px] sm:text-[15px]',
                phase === 'done'
                  ? 'border border-[#2f9e5b]/40 bg-[#e2f7e9] text-[#237a47]'
                  : 'bg-gradient-to-b from-[#12795a] to-[#0a4a36] text-white hover:from-[#158868] hover:to-[#0c5a41] disabled:opacity-95',
              )}
            >
              {phase === 'installing' ? (
                <>
                  <span
                    className="size-4 shrink-0 animate-spin rounded-full border-2 border-white/30 border-t-white"
                    aria-hidden
                  />
                  {installLabel}
                </>
              ) : phase === 'done' ? (
                <>
                  <Check className="size-[18px] shrink-0" strokeWidth={3} aria-hidden />
                  {installLabel}
                </>
              ) : (
                <>
                  <ArrowDownToLine className="size-[18px] shrink-0" strokeWidth={2.6} aria-hidden />
                  {installLabel}
                </>
              )}
            </button>

            <Link
              to="/login"
              className="tap flex h-[52px] flex-1 items-center justify-center gap-2 rounded-full border border-[#b9dfd2] bg-white/55 px-4 text-[14px] font-bold text-[#0b3f2f] backdrop-blur transition-colors hover:bg-white sm:max-w-[210px] sm:text-[15px]"
            >
              <Globe className="size-[18px] shrink-0" strokeWidth={2.4} aria-hidden />
              {copy.useBrowser}
            </Link>
          </div>

          {/* Trusted by */}
          <div
            className="hero-in mt-7 flex items-center justify-center gap-3.5"
            style={{ animationDelay: '0.14s' }}
          >
            <div className="flex -space-x-2.5">
              {PEOPLE.map((person) => (
                <img
                  key={person.src}
                  src={person.src}
                  alt={person.alt}
                  loading="lazy"
                  className="size-10 rounded-full border-2 border-white object-cover shadow-[0_6px_14px_-8px_rgba(8,60,45,0.6)] sm:size-11"
                />
              ))}
            </div>
            <div className="text-left leading-tight">
              <p className="text-[12.5px] font-medium text-[#3d554d]">{copy.trustedA}</p>
              <p className="text-[15px] font-bold text-[#0b3f2f]">{copy.trustedB}</p>
            </div>
          </div>

          {/* Dashboard picture */}
          <div
            className="hero-in mt-8 w-full"
            style={{ animationDelay: '0.18s' }}
          >
            <DashboardMock />
          </div>

          {/* Why chip */}
          <span className="hero-in mt-10 inline-flex items-center gap-1.5 rounded-full border border-[#b9e8da] bg-[#dff7ee] px-3.5 py-1.5 text-[12px] font-semibold text-[#0e8a6d]">
            <Sparkles className="size-3.5" aria-hidden />
            {copy.why}
          </span>

          <h2 className="mt-3 font-headline text-[clamp(26px,7vw,34px)] font-bold leading-[1.12] tracking-[-0.025em] text-[#0b3f2f]">
            {copy.everything[0]}
            <br />
            <span className="text-[#10b894]">{copy.everything[1]}</span>
          </h2>

          {/* Feature cards */}
          <div className="mt-6 grid w-full grid-cols-1 gap-3 text-left sm:grid-cols-2">
            {copy.features.map((feature) => {
              const Icon = feature.icon as LucideIcon;
              return (
                <div
                  key={feature.title}
                  className="flex items-start gap-3.5 rounded-2xl border border-[#d6efe6] bg-white/85 p-4 shadow-[0_16px_32px_-24px_rgba(8,60,45,0.45)] backdrop-blur"
                >
                  <span className="grid size-12 shrink-0 place-items-center rounded-full bg-[#d9f7ee] text-[#0f9b7d]">
                    <Icon className="size-5" strokeWidth={2.2} aria-hidden />
                  </span>
                  <div>
                    <p className="text-[15px] font-bold leading-tight text-[#0b3f2f]">
                      {feature.title}
                    </p>
                    <p className="mt-1 text-[13px] leading-snug text-[#5a7169]">{feature.text}</p>
                  </div>
                </div>
              );
            })}
          </div>

          {/* Bottom banner */}
          <div className="relative mt-9 w-full overflow-hidden rounded-[26px] border border-[#c4ebde] bg-[linear-gradient(135deg,#c6f5e3_0%,#e3fbf2_55%,#b9f0dd_100%)] px-5 pb-10 pt-6 text-left shadow-[0_26px_50px_-34px_rgba(8,60,45,0.5)] sm:px-7">
            <div className="relative z-10 flex flex-col items-center gap-4 sm:flex-row sm:justify-between sm:text-left">
              <div className="max-w-[240px] text-center sm:text-left">
                <p className="font-headline text-[19px] font-bold leading-tight tracking-[-0.02em] text-[#0b3f2f] sm:text-[21px]">
                  {copy.bannerTitle}
                </p>
                <p className="mt-1.5 text-[12.5px] font-medium text-[#3d554d]">{copy.bannerSub}</p>
              </div>

              <button
                type="button"
                onClick={handleInstall}
                disabled={phase === 'installing'}
                className={clsx(
                  'tap flex h-12 shrink-0 items-center justify-center gap-2 rounded-full px-5 text-[14px] font-bold shadow-[0_14px_26px_-14px_rgba(12,90,65,0.95)] transition-all duration-300',
                  phase === 'done'
                    ? 'border border-[#2f9e5b]/40 bg-[#e2f7e9] text-[#237a47]'
                    : 'bg-gradient-to-b from-[#12795a] to-[#0a4a36] text-white hover:from-[#158868] hover:to-[#0c5a41] disabled:opacity-95',
                )}
              >
                {phase === 'installing' ? (
                  <>
                    <span
                      className="size-4 shrink-0 animate-spin rounded-full border-2 border-white/30 border-t-white"
                      aria-hidden
                    />
                    {installLabel}
                  </>
                ) : phase === 'done' ? (
                  <>
                    <Check className="size-[18px] shrink-0" strokeWidth={3} aria-hidden />
                    {installLabel}
                  </>
                ) : (
                  <>
                    <ArrowDownToLine className="size-[18px] shrink-0" strokeWidth={2.6} aria-hidden />
                    {installLabel}
                  </>
                )}
              </button>
            </div>

            {/* Hills at the bottom */}
            <svg
              className="pointer-events-none absolute inset-x-0 bottom-0 h-12 w-full"
              viewBox="0 0 400 60"
              preserveAspectRatio="none"
              aria-hidden
            >
              <path
                d="M0 46 C 70 22, 140 40, 210 34 C 280 28, 340 16, 400 32 L400 60 L0 60 Z"
                fill="#4fd4b2"
                opacity="0.55"
              />
              <path
                d="M0 52 C 90 34, 160 48, 240 44 C 310 40, 360 36, 400 44 L400 60 L0 60 Z"
                fill="#0f9b7d"
                opacity="0.5"
              />
            </svg>
          </div>
        </section>

        <div className="h-8" />
      </div>
    </div>
  );
}
