/** The logo gets at least this long on screen, so it never flashes past. */
export const SPLASH_MS = 320;

/**
 * One loading screen for both the website and the installed app: the logo and
 * the sweep line, nothing else. Kept short so the app opens fast.
 */
export function Splash() {
  return (
    <div className="fixed inset-0 z-[60] flex flex-col items-center justify-center bg-[#f3fbf7] px-6">
      <div className="splash-rise flex flex-col items-center text-center">
        <img
          src="/logo-loading.webp"
          alt="TuitionBook"
          width={640}
          height={220}
          loading="eager"
          fetchPriority="high"
          decoding="async"
          className="h-auto w-[min(88vw,360px)]"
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
