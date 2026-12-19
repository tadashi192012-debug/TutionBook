import { useEffect, useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import {
  ArrowDownToLine,
  BarChart3,
  CalendarCheck,
  CalendarDays,
  Check,
  ChevronLeft,
  ChevronRight,
  Globe,
  Menu,
  Search,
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

/** Students inside the phone dashboard: 13 students, some paid, some unpaid. */
const STUDENTS: { name: string; cls: string; fee: number; paid: boolean }[] = [
  { name: 'Rakib Hasan', cls: 'Class 10', fee: 1000, paid: true },
  { name: 'Sadia Islam', cls: 'Class 9', fee: 800, paid: false },
  { name: 'Alim Uddin', cls: 'Class 8', fee: 700, paid: true },
  { name: 'Karim Sheikh', cls: 'Class 8', fee: 700, paid: false },
  { name: 'Lupa Akter', cls: 'Class 11', fee: 1200, paid: true },
  { name: 'Akram Hossain', cls: 'Class 5', fee: 600, paid: false },
  { name: 'Nusrat Jahan', cls: 'Class 9', fee: 800, paid: true },
  { name: 'Tanvir Ahmed', cls: 'Class 10', fee: 1000, paid: true },
  { name: 'Mim Akter', cls: 'Class 7', fee: 600, paid: false },
  { name: 'Hasan Mahmud', cls: 'Class 10', fee: 1000, paid: true },
  { name: 'Rafiq Islam', cls: 'Class 12', fee: 1500, paid: true },
  { name: 'Jannat Ara', cls: 'Class 6', fee: 500, paid: false },
  { name: 'Shafin Khan', cls: 'Class 11', fee: 1200, paid: true },
];

const PAID_COUNT = STUDENTS.filter((s) => s.paid).length;
const UNPAID_COUNT = STUDENTS.length - PAID_COUNT;
const PAID_PCT = Math.round((PAID_COUNT / STUDENTS.length) * 100);
const DUE_TOTAL = STUDENTS.filter((s) => !s.paid).reduce((sum, s) => sum + s.fee, 0);
const taka = (n: number) => `৳${n.toLocaleString('en-US')}`;

type Phase = 'idle' | 'installing' | 'done';

function readLang(): Lang {
  try {
    return window.localStorage.getItem('tb:landing-lang') === 'bn' ? 'bn' : 'en';
  } catch {
    return 'en';
  }
}

/** Small coloured stat card inside the phone dashboard. */
function StatCard({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-xl border border-[#e4efeb] bg-white px-1 py-2 text-center shadow-[0_6px_12px_-10px_rgba(8,60,45,0.4)]">
      <p className="text-[6px] font-bold uppercase tracking-[0.08em] text-[#6f847d]">{label}</p>
      <p className="mt-0.5 text-[11px] font-extrabold leading-none text-[#0b2b22]">{value}</p>
    </div>
  );
}

/**
 * Our own mobile dashboard, drawn as a phone in HTML so the text stays sharp.
 * It copies the real TuitionBook home screen: month switch, paid gauge, stat
 * cards, search, filter chips and the full student list with paid / unpaid marks.
 */
function PhoneDashboard() {
  const arc = 235.6; // half of a circle with radius 75
  return (
    <div className="relative mx-auto w-full max-w-[320px]">
      {/* Soft glow behind the phone */}
      <span
        className="pointer-events-none absolute -inset-x-8 -bottom-6 top-12 rounded-[60px] bg-[radial-gradient(closest-side,rgba(16,191,160,0.45),transparent)] blur-2xl"
        aria-hidden
      />

      {/* Phone frame with a strong shadow all around */}
      <div className="relative overflow-hidden rounded-[38px] border-[6px] border-[#0b2b22] bg-[#eef9f5] shadow-[0_42px_80px_-26px_rgba(8,60,45,0.62),0_22px_40px_-20px_rgba(8,60,45,0.5),0_0_0_1px_rgba(8,60,45,0.08)]">
        {/* White top bar: menu and month switch */}
        <div className="flex items-center justify-between border-b border-[#e3efeb] bg-white px-3 py-2.5">
          <Menu className="size-4 text-[#0b2b22]" strokeWidth={2.4} aria-hidden />
          <span className="flex items-center gap-2 rounded-full border border-[#dcebe6] bg-white px-1.5 py-1 text-[8.5px] font-bold text-[#0b2b22] shadow-[0_4px_10px_-8px_rgba(8,60,45,0.5)]">
            <span className="grid size-4 place-items-center rounded-full border border-[#e4efeb]">
              <ChevronLeft className="size-2.5" strokeWidth={3} aria-hidden />
            </span>
            December
            <span className="grid size-4 place-items-center rounded-full border border-[#e4efeb]">
              <ChevronRight className="size-2.5" strokeWidth={3} aria-hidden />
            </span>
          </span>
        </div>

        <div className="bg-[linear-gradient(180deg,#d6f3e9_0%,#eef9f5_38%,#f6fcfa_100%)] px-2.5 pb-3 pt-3">
          {/* Paid gauge */}
          <div className="relative mx-auto w-[196px] text-center">
            <svg viewBox="0 0 200 112" className="w-full" aria-hidden>
              <path
                d="M 25 96 A 75 75 0 0 1 175 96"
                fill="none"
                stroke="#d7ebe4"
                strokeWidth="16"
                strokeLinecap="round"
              />
              <path
                d="M 25 96 A 75 75 0 0 1 175 96"
                fill="none"
                stroke="#10bfa0"
                strokeWidth="16"
                strokeLinecap="round"
                strokeDasharray={`${(PAID_PCT / 100) * arc} ${arc}`}
              />
            </svg>
            <div className="absolute inset-x-0 top-[42px]">
              <p className="text-[26px] font-extrabold leading-none tracking-[-0.03em] text-[#0b2b22]">
                {PAID_PCT}%
              </p>
              <p className="mt-1 text-[8px] font-bold tracking-[0.08em] text-[#6f847d]">
                {100 - PAID_PCT}% <span className="uppercase">Unpaid</span>
              </p>
            </div>
          </div>

          {/* Stat row */}
          <div className="mt-2.5 grid grid-cols-3 gap-1.5">
            <StatCard label="Students" value={String(STUDENTS.length)} />
            <StatCard label="Paid" value={String(PAID_COUNT)} />
            <StatCard label="Due" value={taka(DUE_TOTAL)} />
          </div>

          {/* Search bar and filters */}
          <div className="mt-3 flex items-center gap-1.5 rounded-full border border-[#e4efeb] bg-white px-2.5 py-1.5 shadow-[0_6px_14px_-10px_rgba(8,60,45,0.45)]">
            <Search className="size-3 shrink-0 text-[#10bfa0]" strokeWidth={2.6} aria-hidden />
            <span className="min-w-0 flex-1 truncate text-[8.5px] font-medium text-[#7d918a]">
              Search name
            </span>
            <span className="rounded-full border border-[#bfe9dc] px-1.5 py-0.5 text-[7px] font-bold text-[#0e9f92]">
              Class: All
            </span>
            <span className="rounded-full border border-[#bfe9dc] px-1.5 py-0.5 text-[7px] font-bold text-[#0e9f92]">
              Batch: All
            </span>
          </div>

          {/* Students heading and chips */}
          <div className="mt-3 flex items-center justify-between gap-1">
            <p className="text-[11.5px] font-extrabold tracking-[-0.01em] text-[#0b2b22]">Students</p>
            <div className="flex items-center gap-1">
              <span className="rounded-full border border-[#e4efeb] bg-white px-1.5 py-0.5 text-[7px] font-bold text-[#e05348]">
                Unpaid {UNPAID_COUNT}
              </span>
              <span className="rounded-full border border-[#e4efeb] bg-white px-1.5 py-0.5 text-[7px] font-bold text-[#0e9f92]">
                Paid {PAID_COUNT}
              </span>
              <span className="flex items-center gap-0.5 rounded-full border border-[#e4efeb] bg-white px-1.5 py-0.5 text-[7px] font-bold text-[#0b2b22]">
                <CalendarDays className="size-2.5 text-[#10bfa0]" aria-hidden />
                December
              </span>
            </div>
          </div>

          {/* Full student list */}
          <div className="mt-2 space-y-1.5">
            {STUDENTS.map((student) => (
              <div
                key={student.name}
                className="flex items-center gap-1.5 rounded-xl border border-[#e4efeb] bg-white py-1.5 pl-2.5 pr-1.5 shadow-[0_6px_14px_-12px_rgba(8,60,45,0.55)]"
              >
                <span className="flex min-w-0 flex-1 items-center gap-1.5">
                  <span className="truncate text-[9.5px] font-bold text-[#0b2b22]">{student.name}</span>
                  <span className="grid size-3.5 shrink-0 place-items-center rounded-full border border-[#dcebe6] text-[#6f847d]">
                    <ChevronRight className="size-2" strokeWidth={3} aria-hidden />
                  </span>
                </span>
                <span className="w-[52px] shrink-0 truncate border-l border-[#edf4f1] pl-1.5 text-[8px] font-semibold text-[#42564f]">
                  {student.cls}
                </span>
                {student.paid ? (
                  <span className="flex w-[66px] shrink-0 items-center justify-center gap-1 rounded-lg border border-[#9be0cb] bg-[#e4f8f1] px-1 py-1 text-[8px] font-bold text-[#0e9f92]">
                    <span className="grid size-3 place-items-center rounded-[4px] bg-[#10bfa0] text-white">
                      <Check className="size-2" strokeWidth={4} aria-hidden />
                    </span>
                    Paid
                  </span>
                ) : (
                  <span className="flex w-[66px] shrink-0 items-center justify-center gap-1 rounded-lg border border-[#f3b9b2] bg-[#fdeceb] px-1 py-1 text-[8px] font-bold leading-none text-[#d9503f]">
                    <span className="size-3 shrink-0 rounded-[4px] border-[1.5px] border-[#e9948a] bg-white" aria-hidden />
                    <span className="flex flex-col items-start leading-tight">
                      <span>Unpaid</span>
                      <span className="text-[6.5px] font-semibold">{taka(student.fee)}</span>
                    </span>
                  </span>
                )}
              </div>
            ))}
          </div>

          {/* Home bar */}
          <span className="mx-auto mt-3 block h-1 w-16 rounded-full bg-[#0b2b22]/20" aria-hidden />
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
        'relative min-h-screen overflow-x-hidden bg-[linear-gradient(180deg,#d6f3e9_0%,#eaf9f4_26%,#f6fcfa_55%,#e6f8f1_100%)] text-[#0b2b22] transition-opacity duration-300 ease-out',
        shown ? 'opacity-100' : 'opacity-0',
      )}
    >
      {/* Soft light blobs */}
      <span
        className="pointer-events-none absolute inset-x-0 top-0 h-[520px] bg-[radial-gradient(45%_50%_at_18%_10%,rgba(255,255,255,0.8),transparent_70%),radial-gradient(40%_45%_at_88%_22%,rgba(16,191,160,0.28),transparent_70%)]"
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
        <header className="relative flex items-center justify-between gap-2 sm:gap-3">
          {/* The real logo with its "for smart teachers" line, at the top */}
          <img
            src="/logo-loading.png"
            alt="TuitionBook — for smart teachers"
            className="h-12 w-auto shrink-0 select-none max-[375px]:h-11 sm:h-14"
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
                  'absolute bottom-1 left-1 top-1 w-[52px] rounded-lg bg-gradient-to-b from-[#14c9a8] to-[#0ea98f] shadow-[0_5px_12px_-5px_rgba(16,191,160,0.9)] transition-transform duration-300 ease-[cubic-bezier(0.22,1,0.36,1)]',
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
                className="tap flex h-11 w-full items-center rounded-xl bg-gradient-to-b from-[#14c9a8] to-[#0ea98f] px-3.5 text-left text-[13.5px] font-semibold text-white"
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
          <h1 className="hero-in font-headline text-[clamp(38px,10.5vw,54px)] font-bold leading-[1.04] tracking-[-0.035em] text-[#0b2b22]">
            {copy.titleTop}
            <br />
            {copy.titleMid}
            <br />
            <span className="relative inline-block text-[#0fb99c]">
              {copy.titleEnd}
              <svg
                className="absolute -bottom-3 left-1/2 h-3 w-[108%] -translate-x-1/2 text-[#10bfa0]"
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

          {/* Big install button, in the theme colour */}
          <div className="hero-in mt-7 w-full" style={{ animationDelay: '0.1s' }}>
            <button
              type="button"
              onClick={handleInstall}
              disabled={phase === 'installing'}
              className={clsx(
                'tap flex h-[64px] w-full items-center justify-center gap-2.5 rounded-2xl px-6 text-[17px] font-bold shadow-[0_20px_38px_-16px_rgba(16,191,160,0.95)] transition-all duration-300 sm:h-[62px]',
                phase === 'done'
                  ? 'border border-[#10bfa0]/45 bg-[#d9f7ee] text-[#0b8a72]'
                  : 'bg-gradient-to-b from-[#14c9a8] to-[#0ea98f] text-white hover:from-[#1ad2b1] hover:to-[#10b89c] active:scale-[0.99] disabled:opacity-95',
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

          {/* Use in browser: right after the install button, underlined */}
          <Link
            to="/login"
            onClick={(event) => {
              event.preventDefault();
              openBrowser();
            }}
            className="hero-in tap mt-4 inline-flex items-center gap-1.5 text-[15px] font-semibold text-[#0b3f2f] underline decoration-[#10bfa0] decoration-2 underline-offset-4 transition-colors hover:text-[#0e9f92]"
            style={{ animationDelay: '0.12s' }}
          >
            <Globe className="size-4 shrink-0" strokeWidth={2.4} aria-hidden />
            {copy.useBrowser}
          </Link>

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
              <p className="text-[15px] font-bold text-[#0b2b22]">{copy.trustedB}</p>
            </div>
          </div>

          {/* Mobile dashboard picture with a shadow around it */}
          <div className="hero-in mt-10 w-full" style={{ animationDelay: '0.18s' }}>
            <PhoneDashboard />
          </div>

          {/* Why chip */}
          <span className="hero-in mt-12 inline-flex items-center gap-1.5 rounded-full border border-[#bfe9dc] bg-white px-3.5 py-1.5 text-[12px] font-semibold text-[#0e9f92] shadow-[0_8px_18px_-14px_rgba(8,60,45,0.5)]">
            <Sparkles className="size-3.5 text-[#10bfa0]" aria-hidden />
            {copy.why}
          </span>

          <h2 className="mt-3 font-headline text-[clamp(26px,7vw,34px)] font-bold leading-[1.12] tracking-[-0.025em] text-[#0b2b22]">
            {copy.everything[0]}
            <br />
            <span className="text-[#0fb99c]">{copy.everything[1]}</span>
          </h2>

          {/* Feature cards */}
          <div className="mt-6 grid w-full grid-cols-1 gap-3 text-left sm:grid-cols-2">
            {copy.features.map((feature) => {
              const Icon = feature.icon as LucideIcon;
              return (
                <div
                  key={feature.title}
                  className="flex items-start gap-3.5 rounded-2xl border border-[#e4efeb] bg-white p-4 shadow-[0_14px_28px_-22px_rgba(8,60,45,0.45)]"
                >
                  <span className="grid size-12 shrink-0 place-items-center rounded-full bg-[#e0f8f0] text-[#10bfa0]">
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
          <div className="relative mt-9 w-full overflow-hidden rounded-[26px] border border-[#bfe9dc] bg-[linear-gradient(135deg,#c3f3e4_0%,#e8fbf4_55%,#b3efdc_100%)] px-5 pb-14 pt-6 shadow-[0_26px_50px_-34px_rgba(8,60,45,0.5)] sm:px-7">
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
                  'tap flex h-14 w-full shrink-0 items-center justify-center gap-2.5 rounded-2xl px-6 text-[16px] font-bold shadow-[0_16px_30px_-14px_rgba(16,191,160,0.95)] transition-all duration-300 sm:max-w-[300px]',
                  phase === 'done'
                    ? 'border border-[#10bfa0]/45 bg-[#d9f7ee] text-[#0b8a72]'
                    : 'bg-gradient-to-b from-[#14c9a8] to-[#0ea98f] text-white hover:from-[#1ad2b1] hover:to-[#10b89c] active:scale-[0.99] disabled:opacity-95',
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
                fill="#5ad7b8"
                opacity="0.55"
              />
              <path
                d="M0 52 C 90 34, 160 48, 240 44 C 310 40, 360 36, 400 44 L400 60 L0 60 Z"
                fill="#10bfa0"
                opacity="0.5"
              />
            </svg>
          </div>

        </section>

        <div className="h-10" />
      </div>
    </div>
  );
}
