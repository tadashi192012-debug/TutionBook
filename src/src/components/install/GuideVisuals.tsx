import type { CSSProperties, ReactNode } from 'react';
import clsx from 'clsx';
import { asset } from '../../lib/assets';
import {
  ArrowDownToLine,
  ArrowUpRight,
  BookOpen,
  ChevronLeft,
  ChevronRight,
  Compass,
  Download,
  Info,
  Link2,
  Lock,
  MonitorDown,
  MoreVertical,
  Plus,
} from 'lucide-react';
import type { StepVisualKind } from './guideContent';

/** Apple-style share icon: a square with an upward arrow. */
export function ShareGlyph({ className }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      className={className}
      aria-hidden
    >
      <path d="M8 10H6.5A2.5 2.5 0 0 0 4 12.5v6A2.5 2.5 0 0 0 6.5 21h11a2.5 2.5 0 0 0 2.5-2.5v-6A2.5 2.5 0 0 0 17.5 10H16" />
      <path d="M12 15V3" />
      <path d="M8 7l4-4 4 4" />
    </svg>
  );
}

function Frame({
  children,
  className,
  delay = 0,
}: {
  children: ReactNode;
  className?: string;
  delay?: number;
}) {
  return (
    <div
      aria-hidden
      style={{ '--gd': `${delay}ms` } as CSSProperties}
      className={clsx(
        'relative flex h-[56px] w-[90px] shrink-0 items-center justify-center overflow-hidden rounded-xl border border-line bg-white/95 shadow-[inset_0_1px_0_rgba(255,255,255,0.9),0_6px_14px_-10px_rgba(9,61,45,0.35)] sm:h-[62px] sm:w-[100px]',
        className,
      )}
    >
      {children}
    </div>
  );
}

/** Finger-tap marker: moves in, presses the control and sends a ripple. */
function Tap({ style }: { style?: CSSProperties }) {
  return <span aria-hidden className="guide-tap" style={style} />;
}

function SafariBadge({ className }: { className?: string }) {
  return (
    <span
      className={clsx(
        'grid size-8 place-items-center rounded-[10px] bg-gradient-to-b from-[#49b6ff] to-[#1f7ae0] text-white shadow-[0_6px_12px_-7px_rgba(31,122,224,0.8)]',
        className,
      )}
    >
      <Compass className="size-4.5" strokeWidth={2.2} />
    </span>
  );
}

/** Original, lightweight illustrations for each step (no screenshots). */
export function GuideVisual({ kind, delay = 0 }: { kind: StepVisualKind; delay?: number }) {
  switch (kind) {
    case 'safari':
      return (
        <Frame delay={delay}>
          <div className="flex items-center gap-2">
            <SafariBadge className="guide-pulse" />
            <span className="space-y-1">
              <span className="guide-shimmer block h-1.5 w-7 rounded-full bg-ink/15" />
              <span className="block h-1.5 w-4 rounded-full bg-ink/10" />
            </span>
          </div>
        </Frame>
      );

    case 'open-safari':
      return (
        <Frame delay={delay}>
          <div className="flex items-center gap-2">
            <SafariBadge />
            <ArrowUpRight className="guide-nudge size-4 text-accent" strokeWidth={2.6} />
          </div>
        </Frame>
      );

    case 'browser':
      return (
        <Frame className="p-1.5" delay={delay}>
          <div className="guide-glow flex w-full items-center gap-1.5 rounded-lg border border-brand/35 bg-brand-soft px-1.5 py-1.5">
            <img src={asset('/icon-192.png')} alt="" width={20} height={20} className="size-5 rounded-md" />
            <span className="text-[8px] font-bold leading-tight text-ink">TuitionMark</span>
          </div>
        </Frame>
      );

    case 'share':
      return (
        <Frame delay={delay}>
          <div className="flex w-full items-center justify-between rounded-lg border border-line bg-[#f7fbfa] px-1.5 py-1 text-muted">
            <ChevronLeft className="size-2.5" />
            <ChevronRight className="size-2.5" />
            <span className="relative grid size-6 place-items-center rounded-full bg-brand/15 text-accent ring-2 ring-brand/50">
              <ShareGlyph className="size-3.5" />
              <Tap style={{ right: -7, bottom: -7 }} />
            </span>
            <BookOpen className="size-2.5" />
            <Plus className="size-2.5" />
          </div>
        </Frame>
      );

    case 'add-home':
      return (
        <Frame className="p-1.5" delay={delay}>
          <div className="guide-glow guide-shimmer relative flex w-full items-center gap-1.5 overflow-hidden rounded-lg border border-brand/35 bg-brand-soft px-1.5 py-1.5">
            <span className="grid size-5 shrink-0 place-items-center rounded-md border border-brand/35 bg-white text-accent">
              <Plus className="size-3" strokeWidth={2.6} />
            </span>
            <span className="text-[8px] font-bold leading-[1.15] text-ink">Add to Home Screen</span>
            <Tap style={{ right: -2, bottom: -2 }} />
          </div>
        </Frame>
      );

    case 'web-app':
      return (
        <Frame className="p-1.5" delay={delay}>
          <div className="w-full space-y-1">
            <div className="flex items-center gap-1.5">
              <img
                src={asset('/icon-192.png')}
                alt=""
                width={20}
                height={20}
                className="size-5 rounded-md"
              />
              <span className="text-[8px] font-bold text-ink">TuitionMark</span>
            </div>
            <div className="flex items-center justify-between gap-1 rounded-md bg-brand-soft px-1.5 py-1">
              <span className="text-[7.5px] font-semibold leading-tight text-accent">
                Open as Web App
              </span>
              <span className="relative flex h-3.5 w-6 shrink-0 items-center rounded-full bg-brand p-0.5">
                <span className="guide-toggle-knob size-2.5 rounded-full bg-white shadow-sm" />
              </span>
            </div>
          </div>
        </Frame>
      );

    case 'add':
      return (
        <Frame className="p-1.5" delay={delay}>
          <div className="flex h-full w-full flex-col justify-between py-0.5">
            <div className="flex items-center justify-between">
              <span className="text-[8px] text-muted">Cancel</span>
              <span className="relative rounded-full bg-brand px-2 py-0.5 text-[8px] font-bold text-[#04231b] ring-2 ring-brand/25">
                Add
                <Tap style={{ right: -8, bottom: -8 }} />
              </span>
            </div>
            <div className="flex items-center gap-1.5">
              <img
                src={asset('/icon-192.png')}
                alt=""
                width={18}
                height={18}
                className="size-[18px] rounded-[5px]"
              />
              <span className="text-[8px] font-bold text-ink">TuitionMark</span>
            </div>
          </div>
        </Frame>
      );

    case 'menu':
      return (
        <Frame delay={delay}>
          <div className="flex items-center gap-1.5 rounded-lg border border-line bg-[#f7fbfa] px-2 py-1.5">
            <span className="guide-shimmer h-4 w-10 rounded-md border border-line bg-white" />
            <span className="relative grid size-6 place-items-center rounded-full bg-brand/15 text-accent ring-2 ring-brand/50">
              <MoreVertical className="size-3.5" />
              <Tap />
            </span>
          </div>
        </Frame>
      );

    case 'install-row':
      return (
        <Frame className="p-1.5" delay={delay}>
          <div className="guide-glow guide-shimmer relative flex w-full items-center gap-1.5 overflow-hidden rounded-lg border border-brand/35 bg-brand-soft px-1.5 py-1.5">
            <span className="grid size-5 shrink-0 place-items-center rounded-md border border-brand/30 bg-white text-accent">
              <Download className="size-3" />
            </span>
            <span className="text-[8px] font-bold leading-tight text-ink">Install app</span>
            <Tap style={{ right: -2, bottom: -2 }} />
          </div>
        </Frame>
      );

    case 'home-icon':
      return (
        <Frame delay={delay}>
          <div className="flex flex-col items-center gap-1">
            <img
                                src={asset('/icon-192.png')}
              alt=""
              width={32}
              height={32}
              className="guide-drop size-8 rounded-[9px] shadow-[0_6px_12px_-6px_rgba(9,61,45,0.5)] ring-1 ring-black/5"
            />
            <span className="text-[7.5px] font-semibold text-ink-soft">TuitionMark</span>
          </div>
        </Frame>
      );

    case 'address-bar':
      return (
        <Frame className="p-1.5" delay={delay}>
          <div className="flex w-full items-center gap-1 rounded-full border border-line bg-[#f7fbfa] px-1.5 py-1">
            <Lock className="size-2.5 shrink-0 text-muted" />
            <span className="min-w-0 flex-1 truncate text-[7.5px] text-muted">TuitionMark</span>
            <span className="relative grid size-5 shrink-0 place-items-center rounded-full bg-brand/15 text-accent ring-2 ring-brand/50">
              <MonitorDown className="size-3" />
              <Tap style={{ right: -7, bottom: -7 }} />
            </span>
          </div>
        </Frame>
      );

    case 'desktop-install':
      return (
        <Frame className="p-1.5" delay={delay}>
          <div className="guide-glow guide-shimmer relative flex w-full items-center gap-1.5 overflow-hidden rounded-lg border border-brand/35 bg-brand-soft px-1.5 py-1.5">
            <span className="grid size-5 shrink-0 place-items-center rounded-md border border-brand/30 bg-white text-accent">
              <MonitorDown className="size-3" />
            </span>
            <span className="text-[8px] font-bold leading-tight text-ink">Install TuitionMark</span>
            <Tap style={{ right: -2, bottom: -2 }} />
          </div>
        </Frame>
      );

    case 'app-window':
      return (
        <Frame delay={delay}>
          <div className="flex items-center gap-2">
            <div className="guide-window w-14 overflow-hidden rounded-md border border-line bg-[#f7fbfa] shadow-sm">
              <div className="flex items-center gap-0.5 border-b border-line bg-white px-1 py-0.5">
                <span className="size-1 rounded-full bg-danger/70" />
                <span className="size-1 rounded-full bg-warn/70" />
                <span className="size-1 rounded-full bg-brand/70" />
              </div>
              <div className="grid h-5 place-items-center">
                <img
                  src={asset('/icon-192.png')}
                  alt=""
                  width={12}
                  height={12}
                  className="size-3 rounded-[4px]"
                />
              </div>
            </div>
            <ArrowDownToLine className="guide-nudge size-3.5 text-accent" />
          </div>
        </Frame>
      );

    case 'link':
      return (
        <Frame className="p-1.5" delay={delay}>
          <div className="guide-glow guide-shimmer relative flex w-full items-center gap-1.5 overflow-hidden rounded-full border border-brand/35 bg-brand-soft px-2 py-1.5 text-accent">
            <Link2 className="size-3.5 shrink-0" />
            <span className="truncate text-[7.5px] font-bold">TuitionMark link</span>
          </div>
        </Frame>
      );

    case 'info':
    default:
      return (
        <Frame delay={delay}>
          <div className="grid size-9 place-items-center rounded-full bg-brand-soft text-accent">
            <Info className="guide-pulse size-4.5" />
          </div>
        </Frame>
      );
  }
}
