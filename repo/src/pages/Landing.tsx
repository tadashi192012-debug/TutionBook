import { useEffect, useRef, useState, type ReactNode } from 'react';
import { Link } from 'react-router-dom';
import {
  ArrowRight,
  CalendarDays,
  Check,
  ChevronRight,
  FileSpreadsheet,
  HardDrive,
  Layers,
  MessageSquareText,
  ShieldCheck,
  Wallet,
} from 'lucide-react';
import clsx from 'clsx';
import { BrandMark } from '../components/layout/Sidebar';

const COPY = {
  nav: { features: 'About us', how: 'How it works', privacy: 'Privacy' },
  navCta: 'Get the app',
  navOpen: 'Open app',
  hero: {
    eyebrow: 'Free for tutors in Bangladesh',
    titleTop: 'Your Fees',
    titleBottom: 'Organised',
    lead: 'We keep every student, class and monthly fee in one tidy place. Mark a payment in two taps, copy a Bangla reminder and keep a backup — free, offline and private.',
    cta: 'Get Started',
    ctaMobile: 'Get started for free',
    leadMobile: 'Every student, class and monthly fee in one tidy place. Free, offline and private.',
    proof: ['No sign-up form', 'Works offline', 'Data stays on your device'],
  },
  features: {
    label: 'Features',
    heading: 'Everything a tuition month needs',
    lead: 'Fees, dues and the parents who ask about them — handled in one tidy place.',
    cards: [
      {
        title: 'Monthly fee records',
        body: 'One record per student per month, generated in a click. Changing a fee never rewrites last month.',
      },
      {
        title: 'Paid, partial, overdue',
        body: 'Mark a payment in two taps and the row updates with the balance still left.',
      },
      {
        title: 'Classes & batches',
        body: 'Group students the way you actually teach — by class first, then by batch and schedule.',
      },
      {
        title: 'Reminders in Bangla',
        body: 'Copy a ready reminder in English or Bangla and send it on WhatsApp or SMS.',
      },
      {
        title: 'CSV & backups',
        body: 'Bring students in from a spreadsheet, export fee sheets, keep a full backup file.',
      },
      {
        title: 'Private by design',
        body: 'Records never leave this browser. No tracking, no server copy — the account is only for you.',
      },
    ],
  },
  steps: {
    label: 'How it works',
    heading: 'Three steps, every month',
    lead: 'Set the month up once. After that it is only the collecting that takes time.',
    items: [
      { title: 'Add your students', body: 'Name, class and monthly fee. You type it once.' },
      { title: 'Generate the month', body: 'One click creates the fee records — no duplicates, ever.' },
      { title: 'Collect and tick off', body: 'Settle a fee, take a part payment, leave the rest as due.' },
    ],
  },
  privacy: {
    label: 'Privacy',
    heading: 'Your records stay yours',
    lead: 'TuitionBook never sends a student name to a server. Everything lives in your browser, so it keeps working without internet — and a full backup is one click away.',
    chip: 'Stored in this browser',
    points: [
      'Your sign-in is only yours — no student data on any server',
      'Free backup file you can keep anywhere',
      'Works on a phone, a laptop or a coaching-centre PC',
    ],
  },
  cta: {
    heading: 'Ready when you are.',
    lead: 'No form, no waiting. Open the app and add your first student.',
    button: 'Get started free',
  },
  footer: {
    tagline: 'Made for tuition tutors in Bangladesh.',
    local: 'Your data is stored in this browser only.',
    links: { features: 'Features', how: 'How it works', open: 'Open the app' },
  },
};

const FEATURE_ICONS = [CalendarDays, Wallet, Layers, MessageSquareText, FileSpreadsheet, ShieldCheck];

/** Fades a block in the first time it scrolls into view. */
function Reveal({
  children,
  delay = 0,
  className,
}: {
  children: ReactNode;
  delay?: number;
  className?: string;
}) {
  const ref = useRef<HTMLDivElement | null>(null);
  const [shown, setShown] = useState(false);

  useEffect(() => {
    const node = ref.current;
    if (!node) return;
    if (typeof IntersectionObserver === 'undefined') {
      setShown(true);
      return;
    }
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((entry) => entry.isIntersecting)) {
          setShown(true);
          observer.disconnect();
        }
      },
      { rootMargin: '0px 0px -12% 0px', threshold: 0.12 },
    );
    observer.observe(node);
    return () => observer.disconnect();
  }, []);

  return (
    <div
      ref={ref}
      style={{ transitionDelay: `${delay}ms` }}
      className={clsx('reveal', shown && 'reveal-visible', className)}
    >
      {children}
    </div>
  );
}

/** A small frosted chip that labels a section. */
function SectionLabel({ children }: { children: ReactNode }) {
  return (
    <span className="glass inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-[11.5px] font-semibold uppercase tracking-[0.14em] text-brand">
      {children}
    </span>
  );
}

function StartFreeButton({
  label,
  variant = 'primary',
  className,
}: {
  label: string;
  variant?: 'primary' | 'ghost';
  className?: string;
}) {
  return (
    <Link
      to="/"
      className={clsx(
        'tap group inline-flex items-center justify-center gap-2 font-semibold',
        variant === 'primary'
          ? [
              'h-12 rounded-full bg-white px-6 text-[14.5px] text-[#08130d]',
              'shadow-[inset_0_1px_0_rgba(255,255,255,0.95),0_20px_40px_-20px_rgba(140,233,168,0.55)]',
              'hover:bg-[#eaf7ee]',
            ]
          : [
              'glass h-11 rounded-full px-5 text-[13.5px] text-ink',
              'hover:border-line-strong hover:text-white',
            ],
        className,
      )}
    >
      {label}
      {variant === 'primary' ? (
        <ArrowRight
          className="size-4 transition-transform duration-300 group-hover:translate-x-1"
          aria-hidden
        />
      ) : null}
    </Link>
  );
}

const WAVE_PATH =
  'M-16 106C54 32 126 22 188 68c54 40 92 62 146 34 50-26 68-76 132-76 46 0 78 26 112 52 26 20 50 28 78 20';

/** The hand-drawn wave inside the hero panel, with a crest of light running along it. */
function WaveLine() {
  return (
    <svg
      className="pointer-events-none absolute inset-x-0 top-1/2 h-[170px] w-full origin-center -translate-y-1/2 scale-y-[0.6] opacity-60 sm:h-[190px] sm:scale-y-100 sm:opacity-90"
      viewBox="0 0 700 150"
      preserveAspectRatio="none"
      fill="none"
      aria-hidden
    >
      <path
        d={WAVE_PATH}
        stroke="rgba(140,233,168,0.22)"
        strokeWidth="8"
        strokeLinecap="round"
        vectorEffect="non-scaling-stroke"
      />
      <path
        d={WAVE_PATH}
        stroke="url(#hero-wave-shine)"
        strokeWidth="8"
        strokeLinecap="round"
        vectorEffect="non-scaling-stroke"
        className="hero-wave-shine"
      />
      <defs>
        <linearGradient
          id="hero-wave-shine"
          gradientUnits="userSpaceOnUse"
          x1="-280"
          y1="0"
          x2="280"
          y2="0"
        >
          <stop offset="0%" stopColor="rgba(140,233,168,0)" />
          <stop offset="45%" stopColor="#c8ffd8" />
          <stop offset="55%" stopColor="#c8ffd8" />
          <stop offset="100%" stopColor="rgba(140,233,168,0)" />
          <animateTransform
            attributeName="gradientTransform"
            type="translate"
            from="0 0"
            to="1400 0"
            dur="5.4s"
            repeatCount="indefinite"
          />
        </linearGradient>
      </defs>
    </svg>
  );
}

/* ------------------------------------------------------------------ *
 * The app preview inside the phone, drawn in markup so it always
 * matches the live glass theme instead of a stale screenshot.
 * ------------------------------------------------------------------ */
const MOCK_ROWS = [
  { name: 'Ayesha Rahman', meta: 'Class 9 · Batch A', paid: true },
  { name: 'Tanvir Hasan', meta: 'Class 8 · Batch B', paid: true },
  { name: 'Nusrat Jahan', meta: 'Class 7', paid: false },
];

function AppMock() {
  return (
    <div className="relative w-[214px] shrink-0 sm:w-[240px] lg:w-[262px]">
      <span
        className="glow-breathe pointer-events-none absolute -inset-8 rounded-[60%] bg-[radial-gradient(circle_at_50%_45%,rgba(140,233,168,0.28),transparent_68%)]"
        aria-hidden
      />
      <div className="float-soft relative rounded-[34px] border border-white/15 bg-[#07130d]/90 p-[6px] shadow-[0_46px_90px_-34px_rgba(0,0,0,0.95)]">
        <div className="glass-tint relative overflow-hidden rounded-[29px] border border-white/10 px-3 pb-3 pt-2">
          <div className="mx-auto h-1 w-12 rounded-full bg-white/20" aria-hidden />

          <div className="mt-3 flex items-center justify-between">
            <div>
              <p className="text-[8.5px] font-semibold uppercase tracking-[0.16em] text-muted">
                November
              </p>
              <p className="font-display text-[15px] font-semibold leading-tight text-white">
                Collection
              </p>
            </div>
            <span className="grid size-7 place-items-center rounded-full bg-brand-soft text-[10px] font-bold text-brand">
              AR
            </span>
          </div>

          <div className="relative mx-auto mt-3 grid size-[112px] place-items-center">
            <svg viewBox="0 0 120 120" className="absolute inset-0 size-full -rotate-90" aria-hidden>
              <circle cx="60" cy="60" r="52" fill="none" stroke="rgba(255,255,255,0.09)" strokeWidth="9" />
              <circle
                cx="60"
                cy="60"
                r="52"
                fill="none"
                stroke="url(#mock-ring)"
                strokeWidth="9"
                strokeLinecap="round"
                strokeDasharray="327"
                strokeDashoffset="109"
              />
              <defs>
                <linearGradient id="mock-ring" x1="0" y1="0" x2="120" y2="120">
                  <stop offset="0%" stopColor="#c8ffd8" />
                  <stop offset="100%" stopColor="#4bbd7c" />
                </linearGradient>
              </defs>
            </svg>
            <div className="text-center">
              <p className="num text-[21px] font-bold leading-none text-white">12/18</p>
              <p className="mt-1 text-[8.5px] font-semibold uppercase tracking-[0.14em] text-brand">
                Paid
              </p>
            </div>
          </div>

          <div className="mt-3 grid grid-cols-3 gap-1">
            {[
              { label: 'Students', value: '18' },
              { label: 'Paid', value: '12' },
              { label: 'Due', value: '৳6.4k' },
            ].map((stat) => (
              <div
                key={stat.label}
                className="glass-tint rounded-lg border px-1 py-1.5 text-center"
              >
                <p className="text-[7px] font-bold uppercase tracking-[0.1em] text-muted">
                  {stat.label}
                </p>
                <p className="num mt-0.5 text-[10.5px] font-bold leading-none text-white">
                  {stat.value}
                </p>
              </div>
            ))}
          </div>

          <div className="mt-2.5 space-y-1.5">
            {MOCK_ROWS.map((row) => (
              <div
                key={row.name}
                className="flex items-center gap-1.5 rounded-xl border border-white/10 bg-white/[0.035] px-1.5 py-1.5"
              >
                <span className="size-5 shrink-0 rounded-full bg-[linear-gradient(145deg,rgba(140,233,168,0.5),rgba(140,233,168,0.12))]" />
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-[9px] font-semibold leading-tight text-white">
                    {row.name}
                  </span>
                  <span className="block truncate text-[7.5px] leading-tight text-muted">
                    {row.meta}
                  </span>
                </span>
                {row.paid ? (
                  <span className="grid size-4 shrink-0 place-items-center rounded-full bg-brand text-[#08130d]">
                    <Check className="size-2.5" strokeWidth={4} aria-hidden />
                  </span>
                ) : (
                  <span className="rounded-full bg-danger-soft px-1.5 py-0.5 text-[7px] font-bold uppercase tracking-wide text-danger">
                    Due
                  </span>
                )}
                <ChevronRight className="size-2.5 shrink-0 text-white/30" aria-hidden />
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}

export default function Landing() {
  return (
    <div className="relative min-h-full overflow-x-hidden">
      <div className="px-2.5 pt-2.5 sm:px-4 sm:pt-4">
        <div className="mx-auto w-full max-w-[1280px]">
          <header className="glass-strong sheen sticky top-2.5 z-30 flex h-14 items-center gap-3 rounded-full px-3 shadow-[0_18px_40px_-28px_rgba(0,0,0,0.9)] sm:top-4 sm:h-[64px] sm:px-5">
            <Link to="/" className="tap rounded-full" aria-label="TuitionBook home">
              <BrandMark />
            </Link>

            <nav
              className="mx-auto hidden items-center gap-7 text-[12.5px] font-medium text-ink-soft md:flex"
              aria-label="Sections"
            >
              <a href="#features" className="transition-colors hover:text-brand">
                {COPY.nav.features}
              </a>
              <a href="#how" className="transition-colors hover:text-brand">
                {COPY.nav.how}
              </a>
              <a href="#privacy" className="transition-colors hover:text-brand">
                {COPY.nav.privacy}
              </a>
            </nav>

            <div className="ml-auto flex items-center gap-2 sm:gap-3 md:ml-0">
              <Link
                to="/"
                className="tap hidden rounded-full px-2 text-[13px] font-medium text-ink-soft hover:text-brand sm:inline"
              >
                {COPY.navOpen}
              </Link>
              <Link
                to="/"
                className="tap inline-flex h-9 items-center rounded-full bg-white px-4 text-[12.5px] font-semibold text-[#08130d] shadow-[inset_0_1px_0_rgba(255,255,255,0.9),0_10px_24px_-14px_rgba(140,233,168,0.6)] transition-colors hover:bg-[#eaf7ee] sm:h-10 sm:px-5 sm:text-[13px]"
              >
                {COPY.navCta}
              </Link>
            </div>
          </header>

          <div className="relative grid gap-8 px-3 pb-10 pt-8 sm:px-6 sm:pt-12 md:px-8 md:pt-14 lg:grid-cols-[minmax(0,1fr)_auto] lg:items-center lg:gap-10 lg:pb-16">
            <div className="min-w-0">
              <Reveal>
                <span className="glass inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-[11px] font-semibold text-brand">
                  <span className="size-1.5 rounded-full bg-brand shadow-[0_0_10px_2px_rgba(140,233,168,0.6)]" aria-hidden />
                  {COPY.hero.eyebrow}
                </span>
              </Reveal>

              <Reveal delay={60}>
                <h1 className="mt-4 font-headline text-[44px] font-bold uppercase leading-[0.92] tracking-[-0.03em] text-white sm:text-[clamp(44px,7.4vw,86px)] sm:leading-[0.86]">
                  {COPY.hero.titleTop}
                  <br />
                  <span className="text-brand">{COPY.hero.titleBottom}</span>
                </h1>
              </Reveal>

              <Reveal delay={120}>
                <p className="mt-5 max-w-[52ch] text-[14.5px] leading-relaxed text-ink-soft sm:text-[15.5px]">
                  <span className="sm:hidden">{COPY.hero.leadMobile}</span>
                  <span className="hidden sm:inline">{COPY.hero.lead}</span>
                </p>
              </Reveal>

              <Reveal delay={180}>
                <div className="mt-7 flex flex-wrap items-center gap-2.5">
                  <StartFreeButton label={COPY.hero.cta} className="w-full sm:w-auto" />
                  <Link
                    to="/"
                    className="tap glass inline-flex h-12 items-center justify-center gap-2 rounded-full px-5 text-[13.5px] font-semibold text-ink hover:border-line-strong hover:text-white"
                  >
                    {COPY.navOpen}
                    <ChevronRight className="size-4" aria-hidden />
                  </Link>
                </div>
              </Reveal>

              <Reveal delay={240}>
                <ul className="mt-6 flex flex-wrap items-center gap-x-4 gap-y-1.5">
                  {COPY.hero.proof.map((item) => (
                    <li key={item} className="flex items-center gap-1.5 text-[11.5px] font-medium text-muted">
                      <Check className="size-3.5 text-brand" strokeWidth={3} aria-hidden />
                      {item}
                    </li>
                  ))}
                </ul>
              </Reveal>
            </div>

            <Reveal delay={140} className="flex justify-center lg:justify-end">
              <AppMock />
            </Reveal>
          </div>
        </div>
      </div>

      <main>
        {/* The frosted stage the rest of the page sits on. */}
        <div className="relative mx-auto w-full max-w-[1280px] px-2.5 pb-4 sm:px-4">
          <div className="glass-tint overflow-hidden rounded-[26px] border border-line/70 sm:rounded-[34px]">
            <section id="features" className="relative px-4 py-14 sm:px-8 sm:py-16 md:px-10 md:py-20">
              <span
                className="pointer-events-none absolute -left-24 -top-24 size-[320px] rounded-full bg-[radial-gradient(circle,rgba(140,233,168,0.16),transparent_70%)]"
                aria-hidden
              />
              <Reveal className="relative text-center">
                <SectionLabel>{COPY.features.label}</SectionLabel>
                <h2 className="mx-auto mt-4 max-w-[22ch] text-[30px] font-semibold leading-tight tracking-[-0.02em] text-white sm:text-[40px]">
                  {COPY.features.heading}
                </h2>
                <p className="mx-auto mt-3 max-w-[58ch] text-[14.5px] leading-relaxed text-muted">
                  {COPY.features.lead}
                </p>
              </Reveal>

              <div className="mt-9 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
                {COPY.features.cards.map((card, index) => {
                  const Icon = FEATURE_ICONS[index];
                  return (
                    <Reveal key={card.title} delay={index * 70}>
                      <article className="glass lift h-full rounded-2xl border p-5 card-shadow hover:border-brand/30">
                        <span className="inline-flex size-10 items-center justify-center rounded-xl border border-brand/25 bg-brand-soft text-brand">
                          <Icon className="size-[18px]" aria-hidden />
                        </span>
                        <h3 className="mt-4 text-[15.5px] font-semibold text-white">{card.title}</h3>
                        <p className="mt-1.5 text-[13.5px] leading-relaxed text-muted">{card.body}</p>
                      </article>
                    </Reveal>
                  );
                })}
              </div>
            </section>

            <section id="how" className="relative border-t border-line/70 px-4 py-14 sm:px-8 sm:py-16 md:px-10 md:py-20">
              <span
                className="pointer-events-none absolute -right-20 top-0 size-[320px] rounded-full bg-[radial-gradient(circle,rgba(140,233,168,0.12),transparent_70%)]"
                aria-hidden
              />
              <Reveal className="relative text-center">
                <div className="flex justify-center">
                  <SectionLabel>{COPY.steps.label}</SectionLabel>
                </div>
                <h2 className="mx-auto mt-4 max-w-[24ch] text-[30px] font-semibold leading-tight tracking-[-0.02em] text-white sm:text-[40px]">
                  {COPY.steps.heading}
                </h2>
                <p className="mx-auto mt-3 max-w-[58ch] text-[14.5px] leading-relaxed text-muted">
                  {COPY.steps.lead}
                </p>
              </Reveal>

              <div className="relative mt-10 grid gap-3 md:grid-cols-3">
                <span
                  className="pointer-events-none absolute left-[12%] right-[12%] top-[30px] hidden h-px bg-[linear-gradient(90deg,transparent,rgba(140,233,168,0.4),rgba(140,233,168,0.4),transparent)] md:block"
                  aria-hidden
                />
                {COPY.steps.items.map((item, index) => (
                  <Reveal key={item.title} delay={index * 110}>
                    <div className="glass relative h-full rounded-2xl border p-5 text-center card-shadow">
                      <span className="mx-auto flex size-[58px] items-center justify-center rounded-full border border-brand/30 bg-canvas/70 text-[17px] font-semibold text-brand num shadow-[inset_0_1px_0_rgba(255,255,255,0.1)]">
                        {index + 1}
                      </span>
                      <h3 className="mt-3.5 text-[15px] font-semibold text-white">{item.title}</h3>
                      <p className="mx-auto mt-1.5 max-w-[30ch] text-[13.5px] leading-relaxed text-muted">
                        {item.body}
                      </p>
                    </div>
                  </Reveal>
                ))}
              </div>
            </section>

            <section id="privacy" className="relative border-t border-line/70 px-4 py-14 sm:px-8 sm:py-16 md:px-10 md:py-20">
              <Reveal>
                <div className="glass-strong sheen relative overflow-hidden rounded-[24px] border p-6 sm:p-9">
                  <span
                    className="pointer-events-none absolute -right-16 -top-24 size-[320px] rounded-full bg-[radial-gradient(circle,rgba(140,233,168,0.22),transparent_70%)]"
                    aria-hidden
                  />
                  <div className="relative grid gap-8 md:grid-cols-[1.05fr_0.95fr] md:items-center">
                    <div>
                      <span className="glass inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-[11.5px] font-semibold uppercase tracking-[0.14em] text-brand">
                        <ShieldCheck className="size-3.5" aria-hidden />
                        {COPY.privacy.label}
                      </span>
                      <h2 className="mt-4 max-w-[22ch] text-[28px] font-semibold leading-tight tracking-[-0.02em] text-white sm:text-[36px]">
                        {COPY.privacy.heading}
                      </h2>
                      <p className="mt-3 max-w-[52ch] text-[14.5px] leading-relaxed text-ink-soft">
                        {COPY.privacy.lead}
                      </p>
                    </div>
                    <div>
                      <div className="inline-flex items-center gap-2 rounded-full border border-brand/25 bg-brand-soft px-3.5 py-2 text-[12.5px] font-semibold text-brand">
                        <HardDrive className="size-4" aria-hidden />
                        {COPY.privacy.chip}
                      </div>
                      <ul className="mt-4 space-y-2.5">
                        {COPY.privacy.points.map((point) => (
                          <li key={point} className="flex items-start gap-2 text-[13.5px] leading-relaxed text-ink-soft">
                            <Check className="mt-0.5 size-3.5 shrink-0 text-brand" strokeWidth={3} aria-hidden />
                            {point}
                          </li>
                        ))}
                      </ul>
                    </div>
                  </div>
                </div>
              </Reveal>
            </section>
          </div>
        </div>

        <section className="mx-auto w-full max-w-[1280px] px-2.5 pb-4 sm:px-4">
          <Reveal>
            <div className="glass-strong sheen relative overflow-hidden rounded-[26px] border px-6 py-12 text-center sm:rounded-[34px] sm:px-10 sm:py-16">
              <WaveLine />
              <span
                className="pointer-events-none absolute inset-x-0 bottom-0 h-1/2 bg-[radial-gradient(60%_100%_at_50%_100%,rgba(140,233,168,0.16),transparent_70%)]"
                aria-hidden
              />
              <div className="relative">
                <h2 className="mx-auto max-w-[26ch] text-[30px] font-semibold leading-tight tracking-[-0.02em] text-white sm:text-[42px]">
                  {COPY.cta.heading}
                </h2>
                <p className="mx-auto mt-3 max-w-[48ch] text-[14.5px] leading-relaxed text-muted">
                  {COPY.cta.lead}
                </p>
                <div className="mt-7 flex justify-center">
                  <StartFreeButton label={COPY.cta.button} />
                </div>
              </div>
            </div>
          </Reveal>
        </section>
      </main>

      <footer className="mx-auto w-full max-w-[1280px] px-4 pb-10 pt-4 sm:px-6 md:px-8">
        <div className="flex flex-col gap-4 border-t border-line/70 pt-6 md:flex-row md:items-center md:justify-between">
          <div className="flex items-center gap-3">
            <BrandMark />
            <span className="hidden h-8 w-px bg-line sm:block" aria-hidden />
            <p className="text-[12.5px] leading-snug text-muted">
              {COPY.footer.tagline}
              <br className="hidden sm:block" />
              <span className="text-muted/80">{COPY.footer.local}</span>
            </p>
          </div>
          <nav className="flex flex-wrap items-center gap-x-4 gap-y-1 text-[12.5px] font-medium text-muted" aria-label="Footer">
            <a href="#features" className="transition-colors hover:text-brand">
              {COPY.footer.links.features}
            </a>
            <a href="#how" className="transition-colors hover:text-brand">
              {COPY.footer.links.how}
            </a>
            <Link to="/" className="transition-colors hover:text-brand">
              {COPY.footer.links.open}
            </Link>
          </nav>
        </div>
      </footer>
    </div>
  );
}
