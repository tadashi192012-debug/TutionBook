import { useEffect, useState } from 'react';
import { Download, Check } from 'lucide-react';
import { installApp, usePwaInstall } from '../hooks/usePwaInstall';

export default function Install() {
  const { installed, standalone } = usePwaInstall();
  const [phase, setPhase] = useState<'idle' | 'installing' | 'done'>(
    installed || standalone ? 'done' : 'idle',
  );

  useEffect(() => {
    if (installed || standalone) setPhase('done');
  }, [installed, standalone]);

  useEffect(() => {
    if (phase !== 'installing') return;
    const id = window.setTimeout(() => setPhase('done'), 10000);
    return () => window.clearTimeout(id);
  }, [phase]);

  const handleInstall = async () => {
    if (installed || standalone) {
      setPhase('done');
      return;
    }
    setPhase('installing');
    try {
      await installApp();
    } catch {
      // The browser may reject; the timer still finishes.
    }
  };

  return (
    <div className="relative min-h-screen overflow-hidden bg-canvas text-ink">
      <div
        className="pointer-events-none absolute inset-0 bg-[radial-gradient(120%_80%_at_50%_0%,rgba(140,233,168,0.18),transparent_60%)]"
        aria-hidden
      />
      <div className="relative mx-auto flex min-h-screen w-full max-w-[400px] flex-col items-center justify-center px-6 py-10 text-center">
        <img
          src="/logo-loading.png"
          alt="TuitionBook"
          className="hero-in mb-6 h-auto w-[min(46vw,180px)]"
        />

        <h1
          className="hero-in font-headline text-[clamp(28px,7vw,40px)] font-bold leading-tight tracking-[-0.02em] text-ink"
          style={{ animationDelay: '0.06s' }}
        >
          Your fees finally organised
        </h1>
        <p
          className="hero-in mt-2 text-[14px] leading-relaxed text-muted"
          style={{ animationDelay: '0.12s' }}
        >
          Keep students, fees and dues in one private book. Works offline.
        </p>

        {phase === 'idle' ? (
          <>
            <button
              type="button"
              onClick={handleInstall}
              aria-label="Download app"
              title="Download app"
              className="hero-in tap mt-6 flex h-12 w-full items-center justify-center gap-2 rounded-full bg-brand px-6 text-[15px] font-semibold text-[#04231b] shadow-[0_12px_30px_-14px_rgba(16,191,160,0.9)] transition hover:bg-brand-dark"
              style={{ animationDelay: '0.18s' }}
            >
              <Download className="size-5" aria-hidden />
              Download app
            </button>
            <span
              className="hero-in mt-3 text-[12px] font-semibold text-brand"
              style={{ animationDelay: '0.22s' }}
            >
              Free
            </span>
          </>
        ) : phase === 'installing' ? (
          <div
            role="status"
            aria-live="polite"
            className="hero-in mt-6 flex h-12 w-full items-center justify-center gap-2 rounded-full border border-brand/30 bg-brand-soft text-[14px] font-semibold text-brand"
            style={{ animationDelay: '0.18s' }}
          >
            <span
              className="size-4 animate-spin rounded-full border-2 border-brand/25 border-t-brand"
              aria-hidden
            />
            Installing…
          </div>
        ) : (
          <div
            role="status"
            className="hero-in mt-6 flex h-12 w-full items-center justify-center gap-2 rounded-full border border-success/35 bg-success-soft text-[14px] font-semibold text-success"
            style={{ animationDelay: '0.18s' }}
          >
            <Check className="size-5" strokeWidth={3} aria-hidden />
            Check your home screen
          </div>
        )}
      </div>
    </div>
  );
}
