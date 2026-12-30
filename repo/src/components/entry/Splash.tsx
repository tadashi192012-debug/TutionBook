import { asset } from '../../lib/assets';

/** The logo stays on screen for this long, so the first load feels steady. */
export const SPLASH_MS = 1000;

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
        Loading TuitionBook
      </span>
    </div>
  );
}
