import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  BellRing,
  Check,
  FileText,
  Link2,
  Menu,
  Users,
  X,
  type LucideIcon,
} from 'lucide-react';
import clsx from 'clsx';
import { installApp, usePwaInstall } from '../hooks/usePwaInstall';

/** The install flow always shows "Installing…" for this long. */
const INSTALL_MS = 15000;

/** Keeps the landing page on screen while the 15-second install message runs. */
export const INSTALL_FLOW_KEY = 'tb:install-flow';

type Lang = 'en' | 'bn';

const COPY = {
  en: {
    titleTop: 'Manage Tuition',
    titleMid: 'Fees Without',
    titleEnd: 'stress.',
    install: 'Install for free',
    useBrowser: 'use in browser',
    peopleA: 'Real People.',
    peopleB: 'Real Impact',
    everything: ['Everything You Need.', "Nothing You Don't."],
    features: [
      { label: 'Manage students', icon: Users },
      { label: 'Add students by one link', icon: Link2 },
      { label: 'Exam Marks', icon: FileText },
      { label: 'Parents Reminder messages', icon: BellRing },
    ],
  },
  bn: {
    titleTop: 'টিউশন ফি ম্যানেজ করুন',
    titleMid: 'চিন্তা ছাড়াই',
    titleEnd: 'সহজে।',
    install: 'ফ্রিতে ইনস্টল করুন',
    useBrowser: 'ব্রাউজারে ব্যবহার করুন',
    peopleA: 'আসল মানুষ।',
    peopleB: 'আসল প্রভাব',
    everything: ['যা দরকার সব আছে।', 'বাড়তি কিছু নেই।'],
    features: [
      { label: 'শিক্ষার্থী ম্যানেজ করুন', icon: Users },
      { label: 'এক লিংকে শিক্ষার্থী যোগ করুন', icon: Link2 },
      { label: 'পরীক্ষার নম্বর', icon: FileText },
      { label: 'অভিভাবক রিমাইন্ডার মেসেজ', icon: BellRing },
    ],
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

export default function Install() {
  const { installed, standalone } = usePwaInstall();
  const [lang, setLang] = useState<Lang>(readLang);
  const [menuOpen, setMenuOpen] = useState(false);
  const [phase, setPhase] = useState<Phase>('idle');
  const timer = useRef<number | null>(null);
  const copy = COPY[lang];

  useEffect(() => {
    if (installed || standalone) {
      // Fresh open of the installed app: nothing to install here.
      setPhase('done');
    }
  }, [installed, standalone]);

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
    if (phase === 'installing') return;
    if (phase === 'done') return;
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

  return (
    <div className="relative min-h-screen overflow-x-hidden text-ink">
      <span
        className="pointer-events-none absolute inset-x-0 top-0 h-[420px] bg-[radial-gradient(70%_65%_at_50%_0%,rgba(16,191,160,0.16),transparent_70%)]"
        aria-hidden
      />

      <div className="relative mx-auto flex min-h-screen w-full max-w-[560px] flex-col px-5 pb-10 pt-5 sm:px-7 sm:pt-7">
        {/* Top bar: wordmark, language switch, menu */}
        <header className="relative flex items-center justify-between gap-3">
          <span className="font-headline text-[24px] font-bold tracking-[-0.03em] text-ink sm:text-[26px]">
            TuitionBook
          </span>

          <div className="flex items-center gap-2.5">
            <div
              className="flex items-center rounded-xl border border-line-strong bg-surface p-0.5 text-[12px] font-semibold shadow-xs"
              role="group"
              aria-label="Language"
            >
              <button
                type="button"
                onClick={() => chooseLang('bn')}
                aria-pressed={lang === 'bn'}
                className={clsx(
                  'tap rounded-lg px-2.5 py-1.5 transition-colors',
                  lang === 'bn' ? 'bg-brand text-[#04231b]' : 'text-ink-soft hover:text-ink',
                )}
              >
                বাং
              </button>
              <button
                type="button"
                onClick={() => chooseLang('en')}
                aria-pressed={lang === 'en'}
                className={clsx(
                  'tap rounded-lg px-2.5 py-1.5 transition-colors',
                  lang === 'en' ? 'bg-brand text-[#04231b]' : 'text-ink-soft hover:text-ink',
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
              className="tap grid size-10 place-items-center rounded-xl border border-line-strong bg-surface text-ink shadow-xs"
            >
              {menuOpen ? <X className="size-5" aria-hidden /> : <Menu className="size-5" aria-hidden />}
            </button>
          </div>

          {menuOpen ? (
            <div className="glass-strong absolute right-0 top-[52px] z-40 w-[220px] rounded-2xl border p-2 shadow-[0_24px_50px_-24px_rgba(8,37,29,0.35)]">
              <button
                type="button"
                onClick={handleInstall}
                className="tap flex h-11 w-full items-center rounded-xl bg-brand px-3.5 text-left text-[13.5px] font-semibold text-[#04231b]"
              >
                {copy.install}
              </button>
              <Link
                to="/login"
                onClick={() => setMenuOpen(false)}
                className="tap mt-1 flex h-11 w-full items-center rounded-xl px-3.5 text-left text-[13.5px] font-medium text-ink-soft hover:bg-neutral-50"
              >
                {copy.useBrowser}
              </Link>
            </div>
          ) : null}
        </header>

        {/* Hero */}
        <section className="flex flex-1 flex-col items-center pt-10 text-center sm:pt-12">
          <h1 className="hero-in font-headline text-[clamp(38px,10.5vw,54px)] font-bold leading-[1.06] tracking-[-0.03em] text-ink">
            {copy.titleTop}
            <br />
            {copy.titleMid}
            <br />
            <span className="text-brand">{copy.titleEnd}</span>
          </h1>

          <div className="hero-in mt-9 w-full max-w-[340px]" style={{ animationDelay: '0.08s' }}>
            <button
              type="button"
              onClick={handleInstall}
              disabled={phase === 'installing'}
              className={clsx(
                'tap flex h-14 w-full items-center justify-center gap-2.5 rounded-2xl px-6 text-[16px] font-bold shadow-[0_18px_36px_-18px_rgba(16,191,160,0.95)] transition-all duration-300',
                phase === 'done'
                  ? 'border border-success/35 bg-success-soft text-success'
                  : 'border border-brand/45 bg-brand text-[#04231b] hover:bg-brand-dark disabled:opacity-90',
              )}
            >
              {phase === 'installing' ? (
                <>
                  <span
                    className="size-4 animate-spin rounded-full border-2 border-[#04231b]/25 border-t-[#04231b]"
                    aria-hidden
                  />
                  Installing…
                </>
              ) : phase === 'done' ? (
                <>
                  <Check className="size-5" strokeWidth={3} aria-hidden />
                  Check your home screen
                </>
              ) : (
                copy.install
              )}
            </button>

            <Link
              to="/login"
              className="mt-4 inline-block text-[13.5px] font-medium text-muted underline decoration-line-strong underline-offset-4 transition-colors hover:text-accent"
            >
              {copy.useBrowser}
            </Link>
          </div>

          {/* Real People. Real Impact */}
          <div
            className="hero-in mt-10 flex items-center justify-center gap-4"
            style={{ animationDelay: '0.16s' }}
          >
            <div className="flex -space-x-3">
              {PEOPLE.map((person) => (
                <img
                  key={person.src}
                  src={person.src}
                  alt={person.alt}
                  loading="lazy"
                  className="size-11 rounded-full border-2 border-white object-cover shadow-[0_6px_14px_-8px_rgba(8,37,29,0.5)] sm:size-12"
                />
              ))}
            </div>
            <div className="text-left leading-tight">
              <p className="text-[15px] font-bold text-ink">{copy.peopleA}</p>
              <p className="text-[13px] font-medium text-muted">{copy.peopleB}</p>
            </div>
          </div>

          {/* Everything You Need. Nothing You Don't. */}
          <section
            className="hero-in mt-10 w-full rounded-[30px] border border-line-strong bg-surface p-5 shadow-[0_30px_60px_-38px_rgba(8,37,29,0.45)] backdrop-blur-xl sm:p-7"
            style={{ animationDelay: '0.24s' }}
          >
            <h2 className="mx-auto max-w-[18ch] font-headline text-[clamp(22px,5.6vw,28px)] font-bold leading-tight tracking-[-0.02em] text-ink">
              {copy.everything[0]}
              <br />
              <span className="text-accent">{copy.everything[1]}</span>
            </h2>

            <div className="mt-6 grid grid-cols-2 gap-3">
              {copy.features.map((feature) => {
                const Icon = feature.icon as LucideIcon;
                return (
                  <div
                    key={feature.label}
                    className="flex min-h-[128px] flex-col items-center justify-center gap-3 rounded-2xl border border-line bg-canvas/60 px-3 py-4 text-center transition-colors hover:border-brand/35"
                  >
                    <span className="grid size-11 place-items-center rounded-full border border-brand/25 bg-brand-soft text-accent">
                      <Icon className="size-5" aria-hidden />
                    </span>
                    <span className="text-[13px] font-semibold leading-snug text-ink-soft">
                      {feature.label}
                    </span>
                  </div>
                );
              })}
            </div>
          </section>
        </section>
      </div>
    </div>
  );
}
