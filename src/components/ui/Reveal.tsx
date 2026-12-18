import { useEffect, useState, type ReactNode } from 'react';
import clsx from 'clsx';

/**
 * A box that opens smoothly and folds back up when it closes, instead of
 * snapping into place. It grows from its bottom edge while the content under it
 * slides down with it, and when it closes the top folds down first.
 */
export function Reveal({
  open,
  children,
  className,
}: {
  open: boolean;
  children: ReactNode;
  className?: string;
}) {
  const [mounted, setMounted] = useState(open);
  const [shown, setShown] = useState(open);

  useEffect(() => {
    if (open) {
      setMounted(true);
      const frame = window.requestAnimationFrame(() => setShown(true));
      return () => window.cancelAnimationFrame(frame);
    }
    setShown(false);
    // Keep the content in place for one short beat so the fold-up is seen.
    const timer = window.setTimeout(() => setMounted(false), 260);
    return () => window.clearTimeout(timer);
  }, [open]);

  if (!mounted) return null;

  return (
    <div
      className={clsx(
        'grid transition-[grid-template-rows,opacity,transform] duration-300 ease-out',
        shown
          ? 'translate-y-0 grid-rows-[1fr] opacity-100'
          : 'pointer-events-none -translate-y-1 grid-rows-[0fr] opacity-0',
        className,
      )}
    >
      <div className="min-h-0 overflow-hidden">{children}</div>
    </div>
  );
}
