import { useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  ArrowDownToLine,
  BarChart3,
  CalendarCheck,
  Check,
  Globe,
  Menu,
  Sparkles,
  Users,
  Wallet,
  X,
  type LucideIcon,
} from 'lucide-react';
import clsx from 'clsx';
import { requestInstall, usePwaInstall } from '../hooks/usePwaInstall';
import { asset } from '../lib/assets';
import { trackBrowserClick, trackInstallClick } from '../lib/track';

/** How long the full screen fades out or in. */
const FADE_MS = 280;

/** The app's all-round shadow: the same one the month box in the top bar wears. */
const EDGE_SHADOW =
  'shadow-[inset_0_1px_0_rgba(255,255,255,0.55),0_0_0_1px_rgba(9,61,45,0.06),0_1px_3px_rgba(0,0,0,0.1),0_6px_16px_-8px_rgba(0,0,0,0.2),0_0_12px_-4px_rgba(0,0,0,0.1),0_14px_28px_-14px_rgba(16,191,160,0.7)]';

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
    trustedB: 'Real teachers.',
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
    titleMid: 'কোনো ঝামেলা',
    titleEnd: 'ছাড়াই।',
    sub: 'বাংলাদেশের স্মার্ট শিক্ষকদের জন্য একটি সহজ, শক্তিশালী ও ফ্রি সমাধান।',
    install: 'Install for free',
    installing: 'Installing…',
    done: 'Check your home screen',
    useBrowser: 'ব্রাউজারে ব্যবহার করুন',
    trustedA: 'Trusted by',
    trustedB: 'Real teachers.',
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
  { src: asset('/landing/people/teacher-1.webp'), alt: 'Bangladeshi teacher' },
  { src: asset('/landing/people/teacher-2.webp'), alt: 'Bangladeshi teacher' },
  { src: asset('/landing/people/teacher-3.webp'), alt: 'Bangladeshi teacher' },
  { src: asset('/landing/people/teacher-4.webp'), alt: 'Bangladeshi teacher' },
  { src: asset('/landing/people/teacher-5.webp'), alt: 'Bangladeshi teacher' },
];

type Phase = 'idle' | 'installing' | 'done';

function readLang(): Lang {
  try {
    return window.localStorage.getItem('tb:landing-lang') === 'bn' ? 'bn' : 'en';
  } catch {
    return 'en';
  }
}

/**
 * The dashboard picture on the landing page: the real app screen inside the
 * same rounded phone frame, with a soft glow and shadows around it.
 */
function PhoneDashboard() {
  return (
    <div className="relative mx-auto w-full max-w-[300px] lg:max-w-[340px]">
      {/* Soft glow behind the phone */}
      <span
        className="pointer-events-none absolute -inset-x-6 -bottom-8 top-6 rounded-[64px] bg-[radial-gradient(closest-side,rgba(16,191,160,0.34),transparent)] blur-2xl"
        aria-hidden
      />

      {/* Phone frame, same shape as before, now with shadows all around */}
      <div className="relative -rotate-[1.5deg] overflow-hidden rounded-[38px] border-[6px] border-[#0b3a2b] bg-[#f7fbfa] shadow-[0_0_0_1px_rgba(9,61,45,0.08),0_2px_6px_rgba(0,0,0,0.12),0_14px_30px_-16px_rgba(9,61,45,0.4),0_42px_80px_-26px_rgba(8,60,45,0.55),0_24px_44px_-18px_rgba(16,191,160,0.35)]">
        <img
          src={asset('/landing/dashboard-screen.webp')}
          alt="TuitionBook dashboard"
          width={720}
          height={1455}
          loading="eager"
          fetchPriority="high"
          decoding="async"
          draggable={false}
          className="block h-auto w-full select-none"
        />
      </div>
    </div>
  );
}

/**
 * The install button, shared by the hero and the bottom banner. It wears the
 * seafoam brand fill, the top bar's all-round shadow and a slow living glow.
 * When the app is already on the device it shows the "done" label instead.
 */
function InstallButton({
  label,
  phase,
  onClick,
  className,
}: {
  label: string;
  phase: Phase;
  onClick: () => void;
  className?: string;
}) {
  return (
    <span className={clsx('relative inline-flex w-full', className)}>
      {phase === 'idle' ? (
        <span
          className="btn-glow pointer-events-none absolute -inset-1 rounded-full bg-[radial-gradient(closest-side,rgba(16,191,160,0.6),transparent)] blur-md"
          aria-hidden
        />
      ) : null}
      <button
        type="button"
        onClick={onClick}
        disabled={phase === 'installing'}
        className={clsx(
          'relative flex h-[60px] w-full items-center justify-center gap-2.5 rounded-full border px-6 text-[16px] font-bold tracking-[-0.01em] transition-colors duration-300',
          phase === 'done'
            ? 'border-success/35 bg-success-soft text-success shadow-[inset_0_1px_0_rgba(255,255,255,0.8),0_0_0_1px_rgba(9,61,45,0.05),0_1px_3px_rgba(0,0,0,0.08),0_6px_16px_-8px_rgba(0,0,0,0.16)]'
            : clsx(
                'btn-alive border-brand/35 bg-gradient-to-b from-[#16c8ac] to-[#10bfa0] text-[#04231b]',
                'hover:from-[#1bd3b6] hover:to-[#12c9a8] disabled:opacity-95',
                EDGE_SHADOW,
              ),
        )}
      >
        {phase === 'installing' ? (
          <>
            <span
              className="size-5 shrink-0 animate-spin rounded-full border-2 border-[#04231b]/25 border-t-[#04231b]"
              aria-hidden
            />
            {label}
          </>
        ) : phase === 'done' ? (
          <>
            <Check className="size-5 shrink-0" strokeWidth={3} aria-hidden />
            {label}
          </>
        ) : (
          <>
            <ArrowDownToLine className="size-5 shrink-0" strokeWidth={2.6} aria-hidden />
            {label}
          </>
        )}
      </button>
    </span>
  );
}

export default function Install() {
  const navigate = useNavigate();
  const { installed, installing } = usePwaInstall();
  const [lang, setLang] = useState<Lang>(readLang);
  const [menuOpen, setMenuOpen] = useState(false);
  // Already on the device: the button says so from the first paint.
  const [phase, setPhase] = useState<Phase>(installed ? 'done' : 'idle');
  const [shown, setShown] = useState(false);
  const fadeTimer = useRef<number | null>(null);
  const copy = COPY[lang];

  // Full screen fades in when the page opens.
  useEffect(() => {
    const id = window.requestAnimationFrame(() => setShown(true));
    return () => window.cancelAnimationFrame(id);
  }, []);

  // The browser says the app is on the device: show the done label.
  useEffect(() => {
    if (installed) setPhase('done');
    else setPhase((current) => (current === 'done' ? 'idle' : current));
  }, [installed]);

  // The wait ended without a real install (for example Chrome could not finish):
  // give the install button back.
  useEffect(() => {
    if (phase === 'installing' && !installed && !installing) {
      setPhase('idle');
    }
  }, [phase, installed, installing]);

  useEffect(() => {
    return () => {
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

  const openBrowser = (source: string) => {
    trackBrowserClick(source);
    setMenuOpen(false);
    fadeThrough(() => navigate('/login'));
  };

  const handleInstall = async (source: string) => {
    if (phase === 'done') return;
    // Count every press on the install button, before anything else happens.
    trackInstallClick(source);
    if (phase !== 'idle') return;
    setMenuOpen(false);
    setPhase('installing');
    // Native browser prompt when offered; otherwise the right install guide.
    // Only the browser can say the install is done: if the user closes the
    // prompt, the button goes back to "Install for free".
    const outcome = await requestInstall().catch(() => 'dismissed' as const);
    if (outcome !== 'accepted') {
      setPhase((current) => (current === 'installing' ? 'idle' : current));
    }
  };

  const installLabel =
    phase === 'installing' ? copy.installing : phase === 'done' ? copy.done : copy.install;

  return (
    <div
      className={clsx(
        'relative min-h-screen overflow-x-hidden bg-[#f3fbf7] bg-[radial-gradient(95%_62%_at_50%_-6%,#d2f6e7_0%,#e9faf2_46%,#f5fcf9_100%),linear-gradient(180deg,#f1fbf6,#f7fcfa)] text-ink transition-opacity duration-300 ease-out',
        shown ? 'opacity-100' : 'opacity-0',
      )}
    >
      <div className="relative mx-auto flex min-h-screen w-full max-w-[560px] flex-col px-5 pb-0 pt-[max(4px,env(safe-area-inset-top))] sm:px-7 sm:pt-2 lg:max-w-[1160px] lg:px-8 lg:pt-3">
        {/* Top bar: logo, language switch, menu */}
        <header className="relative z-40 -mx-3.5 flex items-center justify-between gap-3 sm:mx-0">
          {/* The real logo with its "for smart teachers" line, larger now */}
          <img
            src={asset('/logo-loading.webp')}
            alt="TuitionBook — for smart teachers"
            width={640}
            height={220}
            loading="eager"
            decoding="async"
            className="h-16 w-auto shrink-0 select-none sm:h-20 lg:h-24"
            draggable={false}
          />

          <div className="flex shrink-0 items-center gap-2 sm:gap-2.5">
            {/* Language switch: the pill slides left to right, smooth */}
            <div
              className="relative flex items-center rounded-lg border border-line bg-white/80 p-0.5 text-[10.5px] font-semibold shadow-[0_3px_8px_-5px_rgba(9,61,45,0.35)]"
              role="group"
              aria-label="Language"
            >
              <span
                className={clsx(
                  'absolute bottom-0.5 left-0.5 top-0.5 w-[40px] rounded-md bg-gradient-to-b from-[#16c8ac] to-[#10bfa0] shadow-[0_4px_10px_-5px_rgba(16,191,160,0.9)] transition-transform duration-300 ease-[cubic-bezier(0.22,1,0.36,1)]',
                  lang === 'bn' ? 'translate-x-0' : 'translate-x-[40px]',
                )}
                aria-hidden
              />
              <button
                type="button"
                onClick={() => chooseLang('bn')}
                aria-pressed={lang === 'bn'}
                className={clsx(
                  'tap relative z-10 h-6 w-[40px] rounded-md leading-none transition-colors duration-300',
                  lang === 'bn' ? 'text-[#04231b]' : 'text-ink-soft',
                )}
              >
                বাংলা
              </button>
              <button
                type="button"
                onClick={() => chooseLang('en')}
                aria-pressed={lang === 'en'}
                className={clsx(
                  'tap relative z-10 h-6 w-[40px] rounded-md leading-none transition-colors duration-300',
                  lang === 'en' ? 'text-[#04231b]' : 'text-ink-soft',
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
              className="tap grid size-11 place-items-center rounded-full border border-line bg-white/80 text-ink shadow-[0_3px_8px_-5px_rgba(9,61,45,0.35)] sm:size-12"
            >
              {menuOpen ? <X className="size-5" aria-hidden /> : <Menu className="size-5" aria-hidden />}
            </button>
          </div>

          {menuOpen ? (
            <div className="glass-strong absolute right-0 top-[calc(100%+8px)] z-50 w-[220px] rounded-2xl border p-2 shadow-[inset_0_1px_0_rgba(255,255,255,1),0_2px_8px_-2px_rgba(9,61,45,0.1),0_32px_68px_-30px_rgba(9,61,45,0.4)]">
              <button
                type="button"
                onClick={() => void handleInstall('menu')}
                className={clsx(
                  'tap flex h-11 w-full items-center rounded-xl px-3.5 text-left text-[13.5px] font-semibold',
                  phase === 'done'
                    ? 'border border-success/35 bg-success-soft text-success'
                    : 'border border-brand/35 bg-gradient-to-b from-[#16c8ac] to-[#10bfa0] text-[#04231b]',
                )}
              >
                {installLabel}
              </button>
              <button
                type="button"
                onClick={() => openBrowser('menu')}
                className="tap mt-1 flex h-11 w-full items-center rounded-xl px-3.5 text-left text-[13.5px] font-medium text-ink-soft underline decoration-brand decoration-2 underline-offset-4 hover:bg-neutral-50 hover:text-accent"
              >
                {copy.useBrowser}
              </button>
            </div>
          ) : null}
        </header>

        {/* Hero */}
        <section className="pt-5 sm:pt-7 lg:pt-8">
          <div className="grid items-center gap-10 lg:grid-cols-2 lg:gap-12">
            {/* On phone this text comes first; on PC it sits on the right */}
            <div
              className={clsx(
                'flex flex-col items-center text-center lg:order-2',
                lang === 'bn' ? 'lg:items-center lg:text-center' : 'lg:items-start lg:text-left',
              )}
            >
              <h1
                className={clsx(
                  'hero-in font-display font-bold tracking-[-0.035em] text-ink',
                  lang === 'bn'
                    ? 'text-[30px] leading-[1.18] sm:text-[38px] lg:text-[44px]'
                    : 'text-[clamp(36px,10vw,52px)] leading-[1.08] lg:text-[clamp(46px,4.6vw,62px)]',
                )}
              >
                {copy.titleTop}
                <br />
                <span className="inline-block">{copy.titleMid}</span>
                <br />
                <span className="relative inline-block text-accent">
                  {copy.titleEnd}
                  <svg
                    className="absolute -bottom-3 left-1/2 h-3 w-[108%] -translate-x-1/2 text-brand"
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
                className="hero-in mt-7 max-w-[32ch] text-[15.5px] font-medium leading-relaxed text-ink-soft sm:text-[16.5px] lg:text-[18px]"
                style={{ animationDelay: '0.06s' }}
              >
                {copy.sub}
              </p>

              {/* Big install button, with "Use in browser" right after it */}
              <div className="hero-in mt-7 w-full max-w-[380px]" style={{ animationDelay: '0.1s' }}>
                <InstallButton
                  label={installLabel}
                  phase={phase}
                  onClick={() => void handleInstall('hero')}
                />
                <div
                  className={clsx(
                    'mt-4 flex justify-center',
                    lang === 'bn' ? 'lg:justify-center' : 'lg:justify-start',
                  )}
                >
                  <button
                    type="button"
                    onClick={() => openBrowser('hero')}
                    className="tap inline-flex items-center gap-1.5 text-[14px] font-semibold text-ink-soft underline decoration-brand decoration-2 underline-offset-4 transition-colors hover:text-accent"
                  >
                    <Globe className="size-4 shrink-0" strokeWidth={2.4} aria-hidden />
                    {copy.useBrowser}
                  </button>
                </div>
              </div>

              {/* Real people, real impact */}
              <div
                className={clsx(
                  'hero-in mt-8 flex items-center justify-center gap-3.5',
                  lang === 'bn' ? 'lg:justify-center' : 'lg:justify-start',
                )}
                style={{ animationDelay: '0.14s' }}
              >
                <div className="flex -space-x-2.5">
                  {PEOPLE.map((person) => (
                    <img
                      key={person.src}
                      src={person.src}
                      alt={person.alt}
                      width={96}
                      height={96}
                      loading="lazy"
                      decoding="async"
                      className="size-10 rounded-full border-2 border-white object-cover shadow-[0_6px_14px_-8px_rgba(8,60,45,0.6)] sm:size-11"
                    />
                  ))}
                </div>
                <div className="text-left leading-tight">
                  <p className="text-[12.5px] font-medium text-muted">{copy.trustedA}</p>
                  <p className="text-[15px] font-bold text-ink">{copy.trustedB}</p>
                </div>
              </div>
            </div>

            {/* Dashboard picture: at the bottom on phone, on the left side on PC */}
            <div className="hero-in w-full lg:order-1" style={{ animationDelay: '0.18s' }}>
              <PhoneDashboard />
            </div>
          </div>

          {/* Why chip and features */}
          <div className="mt-14 flex flex-col items-center lg:mt-20">
            <span className="hero-in inline-flex items-center gap-1.5 rounded-full border border-brand/25 bg-brand-soft px-3.5 py-1.5 text-[12px] font-semibold text-accent">
              <Sparkles className="size-3.5" aria-hidden />
              {copy.why}
            </span>

            <h2 className="mt-3 text-center font-display text-[clamp(26px,7vw,34px)] font-bold leading-[1.15] tracking-[-0.03em] text-ink lg:text-[38px]">
              {copy.everything[0]}
              <br />
              <span className="text-accent">{copy.everything[1]}</span>
            </h2>

            {/* Feature cards */}
            <div className="mt-6 grid w-full grid-cols-1 gap-3 text-left sm:grid-cols-2 lg:mt-8 lg:grid-cols-4 lg:gap-4">
              {copy.features.map((feature) => {
                const Icon = feature.icon as LucideIcon;
                return (
                  <div
                    key={feature.title}
                    className="glass lift flex items-start gap-3.5 rounded-2xl border p-4 card-shadow hover:border-brand/30 lg:p-5"
                  >
                    <span className="grid size-12 shrink-0 place-items-center rounded-full border border-brand/25 bg-brand-soft text-accent">
                      <Icon className="size-5" strokeWidth={2.2} aria-hidden />
                    </span>
                    <div>
                      <p className="text-[15px] font-bold leading-tight text-ink">{feature.title}</p>
                      <p className="mt-1 text-[13px] leading-snug text-muted">{feature.text}</p>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          {/* Bottom banner */}
          <div className="glass-strong sheen relative mt-10 w-full overflow-hidden rounded-[28px] border px-5 pb-7 pt-7 shadow-[inset_0_1px_0_rgba(255,255,255,1),0_0_0_1px_rgba(9,61,45,0.05),0_1px_3px_rgba(0,0,0,0.1),0_6px_16px_-8px_rgba(0,0,0,0.2)] sm:px-7 lg:mt-14 lg:px-10 lg:py-9">
            <span
              className="pointer-events-none absolute -top-24 left-1/2 size-[300px] -translate-x-1/2 rounded-full bg-[radial-gradient(circle,rgba(16,191,160,0.22),transparent_70%)]"
              aria-hidden
            />
            <div className="relative z-10 flex flex-col items-center">
              <p className="max-w-[280px] text-center font-display text-[19px] font-bold leading-tight tracking-[-0.02em] text-ink sm:text-[21px] lg:max-w-none lg:text-[24px]">
                {copy.bannerTitle}
              </p>
              <p className="mt-1.5 text-center text-[13px] font-medium text-muted lg:text-[14px]">{copy.bannerSub}</p>
              <div className="mt-5 flex w-full justify-center">
                <InstallButton
                  label={installLabel}
                  phase={phase}
                  onClick={() => void handleInstall('banner')}
                  className="max-w-[320px]"
                />
              </div>
            </div>
          </div>
        </section>

        <div className="h-10" />
      </div>
    </div>
  );
}
