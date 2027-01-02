import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import clsx from 'clsx';
import { Check, Compass, Copy, Info, X } from 'lucide-react';
import { closeInstallGuide, usePwaInstall } from '../../hooks/usePwaInstall';
import { browserNameOf, buildGuide, originText } from './guideContent';
import { GuideVisual } from './GuideVisuals';
import { asset } from '../../lib/assets';

const ORIGIN =
  typeof window !== 'undefined' ? window.location.origin : 'https://tution-book.vercel.app';

/**
 * One modal for every platform that needs manual install steps:
 * iOS Safari, other iOS browsers, in-app browsers, Android without the native
 * prompt, desktop browsers without the prompt, and unsupported browsers.
 * The native Android / desktop Chromium prompt never uses this modal.
 */
export function InstallGuide() {
  const { guideOpen, platform } = usePwaInstall();
  const [visible, setVisible] = useState(false);
  const [closing, setClosing] = useState(false);
  const [copied, setCopied] = useState(false);
  const closeRef = useRef<HTMLButtonElement>(null);
  const copyTimer = useRef<number | null>(null);

  // Keep the panel mounted through its short exit animation.
  useEffect(() => {
    if (guideOpen && !visible) {
      setVisible(true);
      setClosing(false);
      setCopied(false);
      return;
    }
    if (guideOpen || !visible) return;
    setClosing(true);
    const timer = window.setTimeout(() => {
      setVisible(false);
      setClosing(false);
    }, 220);
    return () => window.clearTimeout(timer);
  }, [guideOpen, visible]);

  // Scroll lock, Escape key, focus hand-off and cleanup while the panel is shown.
  useEffect(() => {
    if (!visible) return;
    const previousOverflow = document.body.style.overflow;
    const previousFocus = document.activeElement as HTMLElement | null;
    document.body.style.overflow = 'hidden';

    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.stopPropagation();
        closeInstallGuide();
      }
    };
    document.addEventListener('keydown', onKeyDown);

    const focusTimer = window.setTimeout(() => {
      closeRef.current?.focus({ preventScroll: true });
    }, 40);

    return () => {
      document.removeEventListener('keydown', onKeyDown);
      document.body.style.overflow = previousOverflow;
      window.clearTimeout(focusTimer);
      if (previousFocus && previousFocus.isConnected) {
        previousFocus.focus({ preventScroll: true });
      }
    };
  }, [visible]);

  useEffect(() => {
    return () => {
      if (copyTimer.current) window.clearTimeout(copyTimer.current);
    };
  }, []);

  if (!visible) return null;

  const guide = buildGuide(platform);
  const domain = originText(ORIGIN);
  const browserName = browserNameOf(platform);

  const copyLink = async () => {
    const text = ORIGIN;
    let ok = false;
    try {
      await navigator.clipboard.writeText(text);
      ok = true;
    } catch {
      try {
        const area = document.createElement('textarea');
        area.value = text;
        area.setAttribute('readonly', '');
        area.style.position = 'fixed';
        area.style.opacity = '0';
        document.body.appendChild(area);
        area.select();
        ok = document.execCommand('copy');
        document.body.removeChild(area);
      } catch {
        ok = false;
      }
    }
    if (!ok) return;
    setCopied(true);
    if (copyTimer.current) window.clearTimeout(copyTimer.current);
    copyTimer.current = window.setTimeout(() => setCopied(false), 2200);
  };

  return createPortal(
    <div className="fixed inset-0 z-[95] flex items-end justify-center sm:items-center sm:p-4">
      <div
        className={clsx(
          'absolute inset-0 bg-[#06201a]/45 backdrop-blur-[2px]',
          closing ? 'overlay-out' : 'overlay-in',
        )}
        onClick={closeInstallGuide}
        aria-hidden
      />

      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="install-guide-title"
        aria-describedby="install-guide-description"
        tabIndex={-1}
        className={clsx(
          'glass-strong relative z-10 flex max-h-[92dvh] w-full flex-col overflow-hidden rounded-t-[28px] border border-line bg-[#f8fdfb]/95 shadow-[0_-18px_60px_-24px_rgba(9,61,45,0.45)] focus:outline-none sm:max-w-[470px] sm:rounded-[28px] sm:shadow-[0_32px_80px_-30px_rgba(9,61,45,0.45)]',
          closing ? 'install-sheet-out' : 'install-sheet-in',
        )}
      >
        <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-5 pb-[max(20px,env(safe-area-inset-bottom))] pt-3 sm:px-6 sm:pb-6 sm:pt-4">
          <span
            className="mx-auto mb-4 block h-1 w-10 rounded-full bg-ink/15 sm:hidden"
            aria-hidden
          />

          {/* Header */}
          <div className="flex items-start gap-3.5">
            <img
              src={asset('/icon-192.png')}
              alt="TuitionMark app icon"
              width={64}
              height={64}
              className="install-icon-in size-16 shrink-0 rounded-[18px] shadow-[0_10px_24px_-12px_rgba(9,61,45,0.55)] ring-1 ring-black/5"
            />
            <div className="min-w-0 flex-1 pt-0.5">
              <p className="text-[10.5px] font-bold uppercase tracking-[0.14em] text-accent">
                {guide.eyebrow}
              </p>
              <h2
                id="install-guide-title"
                className="mt-0.5 font-display text-[21px] font-bold leading-tight tracking-[-0.02em] text-ink sm:text-[23px]"
              >
                {guide.title}
              </h2>
            </div>
            <button
              ref={closeRef}
              type="button"
              onClick={closeInstallGuide}
              aria-label="Close installation guide"
              className="tap -mr-2 -mt-2 grid size-11 shrink-0 place-items-center rounded-full text-muted hover:bg-neutral-100 hover:text-ink"
            >
              <X className="size-5" aria-hidden />
            </button>
          </div>

          <p
            id="install-guide-description"
            className="mt-3 text-[14px] font-medium leading-relaxed text-ink-soft"
          >
            {guide.description}
          </p>

          {/* Helpful note */}
          <div className="mt-3.5 flex items-start gap-2.5 rounded-2xl border border-brand/20 bg-brand-soft px-3.5 py-3 text-[12px] leading-relaxed text-accent sm:text-[12.5px]">
            <Info className="mt-0.5 size-4 shrink-0" aria-hidden />
            <p>{guide.note}</p>
          </div>

          {/* Animated progress strip: shows how short and easy the guide is. */}
          <div className="mt-4 flex items-center gap-2.5">
            <span className="relative h-1.5 flex-1 overflow-hidden rounded-full bg-brand/12">
              <span className="install-progress block h-full w-full rounded-full bg-gradient-to-r from-[#16c8ac] via-[#10bfa0] to-[#8be8d6]" />
            </span>
            <span className="inline-flex items-center gap-1 text-[10.5px] font-bold uppercase tracking-[0.1em] text-accent">
              <span className="guide-blink size-1.5 rounded-full bg-brand" aria-hidden />
              {guide.steps.length} easy steps
            </span>
          </div>

          {/* Steps: each card slides in, then its visual shows the real tap. */}
          <ol className="mt-3 space-y-2.5">
            {guide.steps.map((step, index) => (
              <li
                key={step.title}
                className="install-step relative flex items-center gap-2.5 rounded-2xl border border-line bg-white/85 p-2.5 shadow-[inset_0_1px_0_rgba(255,255,255,0.9),0_8px_20px_-18px_rgba(9,61,45,0.35)] sm:gap-3 sm:p-3"
                style={{ animationDelay: `${120 + index * 85}ms` }}
              >
                {index < guide.steps.length - 1 ? (
                  <span
                    aria-hidden
                    className="pointer-events-none absolute left-[22px] top-[36px] -bottom-[12px] w-px bg-gradient-to-b from-brand/45 via-brand/25 to-transparent sm:left-[24px]"
                  />
                ) : null}
                <span className="relative z-10 grid size-6 shrink-0 place-items-center rounded-full bg-gradient-to-b from-[#16c8ac] to-[#10bfa0] text-[11.5px] font-bold text-[#04231b] shadow-[0_4px_10px_-5px_rgba(16,191,160,0.9)]">
                  {index + 1}
                </span>
                <div className="min-w-0 flex-1">
                  <p className="text-[13px] font-bold leading-snug text-ink sm:text-[13.5px]">
                    {step.title}
                  </p>
                  <p className="mt-0.5 text-[11.5px] leading-snug text-muted sm:text-[12px]">
                    {step.text}
                  </p>
                </div>
                <GuideVisual kind={step.visual} delay={180 + index * 85 + 240} />
              </li>
            ))}
          </ol>

          {/* Safari tip / copy link */}
          {guide.showCopyLink ? (
            <div className="mt-4 rounded-2xl border border-line bg-white/85 p-3.5">
              <div className="flex items-center gap-2">
                <Compass className="size-4 shrink-0 text-accent" aria-hidden />
                <p className="text-[13px] font-bold text-ink">
                  {guide.showSafariTip ? 'Best experience in Safari' : 'Copy the link for Safari'}
                </p>
              </div>
              <p className="mt-1 text-[12px] leading-relaxed text-muted">
                {guide.showSafariTip
                  ? 'For the same steps in Safari, open this address in Safari on your device.'
                  : 'Open Safari, paste this address in the toolbar, then follow the Share steps.'}
              </p>
              <div className="mt-2.5 flex items-center gap-2">
                <code className="min-w-0 flex-1 truncate rounded-lg border border-line bg-neutral-50 px-2.5 py-2 text-[11.5px] font-medium text-ink-soft">
                  {domain}
                </code>
                <button
                  type="button"
                  onClick={() => void copyLink()}
                  className="tap flex h-9 shrink-0 items-center gap-1.5 rounded-full border border-brand/35 bg-brand-soft px-3 text-[11.5px] font-bold text-accent hover:bg-brand/15"
                >
                  {copied ? (
                    <Check className="size-3.5" strokeWidth={2.8} aria-hidden />
                  ) : (
                    <Copy className="size-3.5" aria-hidden />
                  )}
                  {copied ? 'Copied' : 'Copy link'}
                </button>
              </div>
              {platform.isIos && guide.showSafariTip ? (
                <p className="mt-2 text-[11px] leading-snug text-muted">
                  Not using Safari right now? Open {browserName} if Safari is not your default
                  browser, or paste the link into Safari manually.
                </p>
              ) : null}
            </div>
          ) : null}

          {/* No fake install button on iOS: only a close action. */}
          <button
            type="button"
            onClick={closeInstallGuide}
            className="tap mt-5 flex h-12 w-full items-center justify-center rounded-full border border-brand/35 bg-gradient-to-b from-[#16c8ac] to-[#10bfa0] px-5 text-[14.5px] font-bold tracking-[-0.01em] text-[#04231b] shadow-[inset_0_1px_0_rgba(255,255,255,0.55),0_0_0_1px_rgba(9,61,45,0.06),0_1px_3px_rgba(0,0,0,0.1),0_6px_16px_-8px_rgba(0,0,0,0.2),0_14px_28px_-14px_rgba(16,191,160,0.7)] hover:from-[#1bd3b6] hover:to-[#12c9a8]"
          >
            {guide.cta}
          </button>
        </div>
      </div>
    </div>,
    document.body,
  );
}
