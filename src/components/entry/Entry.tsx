import { asset } from '../../lib/assets';
import { useEffect, useState } from 'react';
import { Navigate, useNavigate } from 'react-router-dom';
import { ArrowUpRight } from 'lucide-react';
import { getRedirectResult } from 'firebase/auth';
import { AccountSetup } from '../onboarding/AccountSetup';
import { resolveSession } from '../../lib/session';
import { auth } from '../../lib/firebase';
import { readAccount, saveAccount } from '../../lib/account';
import { homeFor } from '../../lib/admin';

type Stage = 'splash' | 'hero' | 'welcome';

/** The logo gets at least this long on screen, so it never flashes past. */
export const SPLASH_MS = 1000;

/**
 * Milliseconds left for the loading screen. The count starts when index.html
 * first paints the logo (window.__tbBootAt), so the app and the logo load
 * together instead of one waiting for the other.
 */
export function splashRemaining(): number {
  if (typeof window === 'undefined') return 0;
  const started = (window as Window & { __tbBootAt?: number }).__tbBootAt;
  if (!started) return SPLASH_MS;
  return Math.max(0, SPLASH_MS - (Date.now() - started));
}

/** Remove the loading screen written in index.html. It is shown only once per page load. */
export function dismissBootSplash() {
  if (typeof document === 'undefined') return;
  document.getElementById('boot-splash')?.remove();
}

/**
 * The way into the app. The logo shows while the session is checked; a teacher
 * who is already signed in (or set up on this device before) goes straight to
 * the dashboard, everyone else lands on the welcome screen.
 */
export default function Entry() {
  const navigate = useNavigate();
  const [stage, setStage] = useState<Stage>('splash');
  const [known, setKnown] = useState(false);
  const [home, setHome] = useState('/app');
  const [checkDone, setCheckDone] = useState(false);
  const [splashDone, setSplashDone] = useState(false);

  useEffect(() => {
    const timer = window.setTimeout(() => setSplashDone(true), splashRemaining());
    return () => window.clearTimeout(timer);
  }, []);

  // Back from Google's sign-in page: save the account note and open the
  // dashboard. Entry is the page the sign-in leaves from, so it is the page
  // the teacher comes back to.
  useEffect(() => {
    const instance = auth;
    if (!instance) return;
    let active = true;
    void getRedirectResult(instance)
      .then((result) => {
        if (!active) return;
        const user = result?.user;
        if (!user) return;
        const existing = readAccount();
        saveAccount({
          uid: user.uid,
          email: user.email ?? '',
          name: user.displayName || existing?.name || 'Teacher',
          institute: existing?.institute ?? '',
          createdAt: existing?.createdAt ?? Date.now(),
        });
        try {
          window.localStorage.setItem('recult:celebrate-home', '1');
        } catch {
          // Celebration is cosmetic; missing storage is fine.
        }
        navigate(homeFor(user.email ?? ''), { replace: true });
      })
      .catch(() => {
        // A failed redirect result leaves the teacher on the welcome screen.
      });
    return () => {
      active = false;
    };
  }, [navigate]);

  useEffect(() => {
    let active = true;
    void resolveSession().then((signedIn) => {
      if (!active) return;
      setKnown(signedIn);
      if (signedIn) setHome(homeFor(readAccount()?.email));
      setCheckDone(true);
    });
    return () => {
      active = false;
    };
  }, []);

  // Leave the logo only once the session question is answered.
  useEffect(() => {
    if (stage !== 'splash' || !splashDone || !checkDone) return;
    setStage(known ? 'welcome' : 'hero');
  }, [stage, splashDone, checkDone, known]);

  // The loading screen from index.html stays on top until the checks finish.
  useEffect(() => {
    if (stage !== 'splash') dismissBootSplash();
  }, [stage]);

  // The loading screen is written in index.html, so it shows only once.
  if (stage === 'splash') {
    return <div className="min-h-screen bg-[#f3fbf7]" aria-hidden />;
  }
  if (stage === 'hero') return <HeroStage onStart={() => setStage('welcome')} />;
  if (stage === 'welcome' && known) return <Navigate to={home} replace />;

  if (stage === 'welcome') {
    return (
      <WelcomeStage
        onDone={() => {
          try {
            window.localStorage.setItem('recult:celebrate-home', '1');
          } catch {
            // Celebration is cosmetic; missing storage is fine.
          }
          navigate(homeFor(readAccount()?.email), { replace: true });
        }}
      />
    );
  }

  return null;
}

/**
 * One loading screen for both the website and the installed app: the logo and
 * the sweep line, nothing else. The phone's own first launch image cannot be
 * changed by code, so this screen is made to look exactly like the one that
 * follows it.
 */
export function Splash() {
  return (
    <div className="fixed inset-0 z-[60] flex flex-col items-center justify-center bg-[#f3fbf7] px-6">
      <div className="splash-rise flex flex-col items-center text-center">
        <img
          src={asset('/logo-loading.webp')}
          alt="TuitionBook"
          width={640}
          height={220}
          loading="eager"
          fetchPriority="high"
          decoding="async"
          className="h-auto w-[min(82vw,320px)]"
        />
      </div>

      <span className="mt-10 h-[3px] w-36 overflow-hidden rounded-full bg-brand/15" aria-hidden>
        <span className="splash-sweep block h-full w-1/2 rounded-full bg-brand" />
      </span>
      <span className="sr-only" role="status">
        Checking your sign-in
      </span>
    </div>
  );
}

/**
 * The first picture a new teacher sees: the boat on the green river, a white
 * fade from the bottom, the greeting and one button. It uses the tall picture
 * on a phone and the wide one on a PC or a tablet held sideways.
 */
function HeroStage({ onStart }: { onStart: () => void }) {
  return (
    <div className="fixed inset-0 z-[60] overflow-hidden bg-[#d9f6ec]">
      <picture>
        <source media="(min-aspect-ratio: 1/1)" srcSet={asset('/landing/hero-wide.webp')} />
        <img
          src={asset('/landing/hero-portrait.webp')}
          alt=""
          width={419}
          height={1024}
          loading="eager"
          fetchPriority="high"
          decoding="async"
          draggable={false}
          className="hero-img fade-in absolute inset-0 size-full select-none object-cover"
        />
      </picture>

      {/* A soft white fade from the bottom, so the text sits on a calm ground. */}
      <div className="hero-fade pointer-events-none absolute inset-x-0 bottom-0 h-[52%] sm:h-[48%]" aria-hidden />

      <div className="absolute inset-x-0 bottom-0 z-10 px-5 pb-[max(28px,env(safe-area-inset-bottom))] sm:px-10 md:px-14 lg:px-20">
        <div className="mx-auto flex w-full max-w-[1180px] flex-col items-center gap-6 text-center md:gap-7">
          <div className="flex flex-col items-center">
            <h1 className="hero-in font-headline text-[clamp(42px,11vw,64px)] font-bold uppercase leading-[0.94] tracking-[-0.02em] text-[#0b4a36] md:text-[clamp(52px,5.6vw,82px)]">
              Hey, teacher
            </h1>
            <p
              className="hero-in font-headline mt-3 text-[clamp(20px,5.4vw,30px)] font-bold leading-tight tracking-[-0.01em] text-accent md:mt-4 md:text-[clamp(24px,2.6vw,36px)]"
              style={{ animationDelay: '0.06s' }}
            >
              Manage your fees smartly
            </p>
          </div>

          <div className="hero-in w-full md:w-auto" style={{ animationDelay: '0.12s' }}>
            <button
              type="button"
              onClick={onStart}
              className="tap hero-cta group flex h-16 w-full items-center justify-between gap-4 rounded-full px-7 font-headline text-[17px] font-semibold text-white md:mx-auto md:h-[62px] md:w-[320px] md:px-8"
            >
              <span>Get started for free</span>
              <ArrowUpRight
                className="size-5 transition-transform duration-300 group-hover:-translate-y-0.5 group-hover:translate-x-0.5"
                aria-hidden
              />
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}

/**
 * The front door. It carries the sign-in itself — the same Google and email
 * buttons as the account step — so nobody meets a second, identical screen
 * before the book is made.
 */
function WelcomeStage({ onDone }: { onDone: () => void }) {
  return (
    <div className="fixed inset-0 z-[60] overflow-y-auto">
      <div className="relative mx-auto flex min-h-full w-full max-w-[430px] flex-col px-6 pb-[max(28px,env(safe-area-inset-bottom))] pt-[max(44px,env(safe-area-inset-top))]">
        <AccountSetup welcome authFirst onDone={onDone} />
      </div>
    </div>
  );
}
