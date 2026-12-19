import { useEffect, useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import {
  ArrowDownToLine,
  BarChart3,
  CalendarCheck,
  Check,
  Globe,
  GraduationCap,
  Menu,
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

/** How long the full screen fades out or in. */
const FADE_MS = 280;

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
    trustedA: 'Real person,',
    trustedB: 'Real impact.',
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
    trustedA: 'প্রকৃত মানুষ,',
    trustedB: 'প্রকৃত প্রভাব।',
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

/** Students inside the phone dashboard picture: some paid, some unpaid. */
const STUDENTS: {
  name: string;
  meta: string;
  paid: boolean;
  tone: string;
  initials: string;
}[] = [
  { name: 'Rafiq Ahmed', meta: 'Class 10 · ৳1,000', paid: true, tone: 'bg-[#d9f7ee] text-[#0f8a6a]', initials: 'RA' },
  { name: 'Sadia Islam', meta: 'Class 9 · ৳800', paid: false, tone: 'bg-[#fde8ee] text-[#c1436b]', initials: 'SI' },
  { name: 'Hasan Mahmud', meta: 'Class 10 · ৳1,000', paid: true, tone: 'bg-[#e2f7e9] text-[#2f7d52]', initials: 'HM' },
  { name: 'Nusrat Jahan', meta: 'Class 8 · ৳700', paid: false, tone: 'bg-[#efe9fb] text-[#7c5cd6]', initials: 'NJ' },
  { name: 'Tanvir Hossain', meta: 'Class 9 · ৳800', paid: true, tone: 'bg-[#d9f7ee] text-[#0f8a6a]', initials: 'TH' },
  { name: 'Mim Akter', meta: 'Class 8 · ৳700', paid: false, tone: 'bg-[#fdf1d8] text-[#b9770e]', initials: 'MA' },
  { name: 'Rakib Khan', meta: 'Class 10 · ৳1,000', paid: true, tone: 'bg-[#e2f7e9] text-[#2f7d52]', initials: 'RK' },
];

type Phase = 'idle' | 'installing' | 'done';

function readLang(): Lang {
  try {
    return window.localStorage.getItem('tb:landing-lang') === 'bn' ? 'bn' : 'en';
  } catch {
    return 'en';
  }
}

/** Small coloured stat card at the top of the phone dashboard. */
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
    <div className="rounded-xl border border-[#e6f2ee] bg-white p-2">
      <span className={clsx('grid size-5 place-items-center rounded-full', tone)}>
        <Icon className="size-2.5" aria-hidden />
      </span>
      <p className="mt-1.5 text-[11px] font-bold leading-none text-[#0b3a2b]">{value}</p>
      <p className="mt-1 truncate text-[7px] font-medium text-[#6b8079]">{label}</p>
    </div>
  );
}

/** The mobile dashboard, drawn as a phone in HTML so the text stays sharp. */
function PhoneDashboard() {
  return (
    <div className="relative mx-auto w-full max-w-[292px]">
      {/* Soft glow behind the phone */}
      <span
        className="pointer-events-none absolute -inset-x-8 -bottom-6 top-12 rounded-[60px] bg-[radial-gradient(closest-side,rgba(16,184,148,0.45),transparent)] blur-2xl"
        aria-hidden
      />

      {/* Phone frame with a strong shadow all around */}
      <div className="relative -rotate-[1.5deg] overflow-hidden rounded-[38px] border-[6px] border-[#0b3a2b] bg-[#f7fbfa] shadow-[0_42px_80px_-26px_rgba(8,60,45,0.62),0_22px_40px_-20px_rgba(8,60,45,0.5),0_0_0_1px_rgba(8,60,45,0.08)]">
        {/* Green header with status bar */}
        <div className="bg-gradient-to-br from-[#0f8f6c] to-[#0a4a36] px-4 pb-4 pt-2 text-white">
          <div className="flex items-center justify-between text-[7.5px] font-medium text-white/70">
            <span>9:41</span>
            <span className="flex items-center gap-1">
              <span className="h-1.5 w-3 rounded-[2px] border border-white/60" />
              <span className="h-1.5 w-3 rounded-[2px] border border-white/60" />
            </span>
          </div>
          <div className="mt-2.5 flex items-center justify-between">
            <div className="flex items-center gap-1.5">
              <GraduationCap className="size-4 text-[#7ef0d4]" aria-hidden />
              <span className="text-[11px] font-bold tracking-tight">TuitionBook</span>
            </div>
            <span className="grid size-6 place-items-center rounded-full bg-white/20 text-[8px] font-bold">
              S
            </span>
          </div>
          <div className="mt-3 flex items-end justify-between">
            <div>
              <p className="text-[15px] font-bold leading-tight">Dashboard</p>
              <p className="text-[8px] text-white/70">Welcome back, Teacher!</p>
            </div>
            <span className="rounded-full bg-white/15 px-2 py-1 text-[7.5px] font-medium">
              This Month
            </span>
          </div>
        </div>

        <div className="px-3 pb-3 pt-3">
          {/* Stat row */}
          <div className="grid grid-cols-3 gap-1.5">
            <StatCard icon={Users} tone="bg-[#d9f7ee] text-[#0f9b7d]" label="Students" value="120" />
            <StatCard icon={Check} tone="bg-[#e2f7e9] text-[#2f9e5b]" label="Paid" value="85" />
            <StatCard icon={Wallet} tone="bg-[#fdf1d8] text-[#c98a16]" label="Due" value="৳12,500" />
          </div>

          {/* Students list */}
          <div className="mt-3 flex items-center justify-between">
            <p className="text-[10.5px] font-bold text-[#0b3a2b]">Students</p>
            <span className="text-[8px] font-semibold text-[#0f9b7d]">View All →</span>
          </div>
          <div className="mt-1.5 space-y-1.5">
            {STUDENTS.map((student) => (
              <div
                key={student.name}
                className="flex items-center gap-2 rounded-xl border border-[#e6f2ee] bg-white px-2 py-1.5"
              >
                <span
                  className={clsx(
                    'grid size-7 shrink-0 place-items-center rounded-full text-[7.5px] font-bold',
                    student.tone,
                  )}
                >
                  {student.initials}
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-[9px] font-bold leading-tight text-[#0b3a2b]">
                    {student.name}
                  </span>
                  <span className="block truncate text-[7.5px] text-[#6b8079]">{student.meta}</span>
                </span>
                <span
                  className={clsx(
                    'flex shrink-0 items-center gap-1 rounded-full px-1.5 py-0.5 text-[7px] font-bold',
                    student.paid
                      ? 'bg-[#d9f7ee] text-[#0f8a6a]'
                      : 'bg-[#fdecec] text-[#c4443a]',
                  )}
                >
                  <span
                    className={clsx(
                      'size-1 rounded-full',
                      student.paid ? 'bg-[#1fbf9a]' : 'bg-[#e05348]',
                    )}
                    aria-hidden
                  />
                  {student.paid ? 'Paid' : 'Unpaid'}
                </span>
              </div>
            ))}
          </div>

          {/* Home bar */}
          <span className="mx-auto mt-3 block h-1 w-16 rounded-full bg-[#0b3a2b]/20" aria-hidden />
        </div>
      </div>
    </div>
  );
}

export default function Install() {
  const navigate = useNavigate();
  const [lang, setLang] = useState<Lang>(readLang);
  const [menuOpen, setMenuOpen] = useState(false);
  const [phase, setPhase] = useState<Phase>('idle');
  const [shown, setShown] = useState(false);
  const timer = useRef<number | null>(null);
  const fadeTimer = useRef<number | null>(null);
  const copy = COPY[lang];

  // Full screen fades in when the page opens.
  useEffect(() => {
    const id = window.requestAnimationFrame(() => setShown(true));
    return () => window.cancelAnimationFrame(id);
  }, []);

  useEffect(() => {
    return () => {
      if (timer.current) window.clearTimeout(timer.current);
      if (fadeTimer.current) window.clearTimeout(fadeTimer.current);
    };
  }, []);

  /** Fade the whole screen out, run the change, then fade back in. */
  const fadeThrough = (change: () => void) => {
    if (fadeTimer.current) window.clearTimeout(fadeTimer.current);
    setShown(false);
    fadeTimer.current = window.setTimeout(() => {
      change();
      window.requestAnimationFrame(() => setShown(true));
    }, FADE_MS);
  };

  const chooseLang = (next: Lang) => {
    if (next === lang) return;
    setMenuOpen(false);
    fadeThrough(() => {
      setLang(next);
      try {
        window.localStorage.setItem('tb:landing-lang', next);
      } catch {
        // The choice still holds for this page.
      }
    });
  };

  const openBrowser = () => {
    setMenuOpen(false);
    fadeThrough(() => navigate('/login'));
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
    <div
      className={clsx(
        'relative min-h-screen overflow-x-hidden bg-[linear-gradient(180deg,#c8f5e5_0%,#e6fbf3_28%,#f5fdfa_55%,#eafaf4_100%)] text-[#0b3a2b] transition-opacity duration-300 ease-out',
        shown ? 'opacity-100' : 'opacity-0',
      )}
    >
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
          {/* The real logo with its "for smart teachers" line, at the top */}
          <img
            src="/logo-loading.png"
            alt="TuitionBook — for smart teachers"
            className="h-10 w-auto shrink-0 select-none sm:h-11"
            draggable={false}
          />

          <div className="flex items-center gap-2.5">
            {/* Language switch: the pill slides left to right, smooth */}
            <div
              className="relative flex items-center rounded-xl border border-white/80 bg-white/70 p-1 text-[12px] font-semibold shadow-[0_4px_10px_-6px_rgba(8,60,45,0.35)] backdrop-blur"
              role="group"
              aria-label="Language"
            >
              <span
                className={clsx(
                  'absolute bottom-1 left-1 top-1 w-[52px] rounded-lg bg-gradient-to-b from-[#18c39d] to-[#0f9b7d] shadow-[0_5px_12px_-5px_rgba(15,155,125,0.9)] transition-transform duration-300 ease-[cubic-bezier(0.22,1,0.36,1)]',
                  lang === 'bn' ? 'translate-x-0' : 'translate-x-[52px]',
                )}
                aria-hidden
              />
              <button
                type="button"
                onClick={() => chooseLang('bn')}
                aria-pressed={lang === 'bn'}
                className={clsx(
                  'tap relative z-10 h-8 w-[52px] rounded-lg transition-colors duration-300',
                  lang === 'bn' ? 'text-white' : 'text-[#0b3f2f]',
                )}
              >
                বাংলা
              </button>
              <button
                type="button"
                onClick={() => chooseLang('en')}
                aria-pressed={lang === 'en'}
                className={clsx(
                  'tap relative z-10 h-8 w-[52px] rounded-lg transition-colors duration-300',
                  lang === 'en' ? 'text-white' : 'text-[#0b3f2f]',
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
              <button
                type="button"
                onClick={openBrowser}
                className="tap mt-1 flex h-11 w-full items-center rounded-xl px-3.5 text-left text-[13.5px] font-medium text-[#0b3f2f] underline decoration-[#10b894] decoration-2 underline-offset-4 hover:bg-white/70"
              >
                {copy.useBrowser}
              </button>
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

          {/* Big install button */}
          <div className="hero-in mt-7 w-full" style={{ animationDelay: '0.1s' }}>
            <button
              type="button"
              onClick={handleInstall}
              disabled={phase === 'installing'}
              className={clsx(
                'tap flex h-[64px] w-full items-center justify-center gap-2.5 rounded-2xl px-6 text-[17px] font-bold shadow-[0_20px_38px_-16px_rgba(12,90,65,0.95)] transition-all duration-300 sm:h-[62px]',
                phase === 'done'
                  ? 'border border-[#2f9e5b]/40 bg-[#e2f7e9] text-[#237a47]'
                  : 'bg-gradient-to-b from-[#12795a] to-[#0a4a36] text-white hover:from-[#158868] hover:to-[#0c5a41] active:scale-[0.99] disabled:opacity-95',
              )}
            >
              {phase === 'installing' ? (
                <>
                  <span
                    className="size-5 shrink-0 animate-spin rounded-full border-2 border-white/30 border-t-white"
                    aria-hidden
                  />
                  {installLabel}
                </>
              ) : phase === 'done' ? (
                <>
                  <Check className="size-5 shrink-0" strokeWidth={3} aria-hidden />
                  {installLabel}
                </>
              ) : (
                <>
                  <ArrowDownToLine className="size-5 shrink-0" strokeWidth={2.6} aria-hidden />
                  {installLabel}
                </>
              )}
            </button>
          </div>

          {/* Real people, real impact */}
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

          {/* Mobile dashboard picture with a shadow around it */}
          <div className="hero-in mt-10 w-full" style={{ animationDelay: '0.18s' }}>
            <PhoneDashboard />
          </div>

          {/* Why chip */}
          <span className="hero-in mt-12 inline-flex items-center gap-1.5 rounded-full border border-[#b9e8da] bg-[#dff7ee] px-3.5 py-1.5 text-[12px] font-semibold text-[#0e8a6d]">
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
          <div className="relative mt-9 w-full overflow-hidden rounded-[26px] border border-[#c4ebde] bg-[linear-gradient(135deg,#c6f5e3_0%,#e3fbf2_55%,#b9f0dd_100%)] px-5 pb-14 pt-6 shadow-[0_26px_50px_-34px_rgba(8,60,45,0.5)] sm:px-7">
            <div className="relative z-10 flex flex-col items-center gap-4">
              <div className="max-w-[280px] text-center">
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
                  'tap flex h-14 w-full shrink-0 items-center justify-center gap-2.5 rounded-2xl px-6 text-[16px] font-bold shadow-[0_16px_30px_-14px_rgba(12,90,65,0.95)] transition-all duration-300 sm:max-w-[300px]',
                  phase === 'done'
                    ? 'border border-[#2f9e5b]/40 bg-[#e2f7e9] text-[#237a47]'
                    : 'bg-gradient-to-b from-[#12795a] to-[#0a4a36] text-white hover:from-[#158868] hover:to-[#0c5a41] active:scale-[0.99] disabled:opacity-95',
                )}
              >
                {phase === 'installing' ? (
                  <>
                    <span
                      className="size-5 shrink-0 animate-spin rounded-full border-2 border-white/30 border-t-white"
                      aria-hidden
                    />
                    {installLabel}
                  </>
                ) : phase === 'done' ? (
                  <>
                    <Check className="size-5 shrink-0" strokeWidth={3} aria-hidden />
                    {installLabel}
                  </>
                ) : (
                  <>
                    <ArrowDownToLine className="size-5 shrink-0" strokeWidth={2.6} aria-hidden />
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

          {/* Use in browser: at the bottom, underlined */}
          <Link
            to="/login"
            onClick={(event) => {
              event.preventDefault();
              openBrowser();
            }}
            className="mt-6 inline-flex items-center gap-1.5 text-[15px] font-semibold text-[#0b3f2f] underline decoration-[#10b894] decoration-2 underline-offset-4 transition-colors hover:text-[#0f9b7d]"
          >
            <Globe className="size-4 shrink-0" strokeWidth={2.4} aria-hidden />
            {copy.useBrowser}
          </Link>
        </section>

        <div className="h-10" />
      </div>
    </div>
  );
}
