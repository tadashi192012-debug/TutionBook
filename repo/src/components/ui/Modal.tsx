import { useEffect, useRef, useState, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { X } from 'lucide-react';
import clsx from 'clsx';

const widths = {
  sm: 'max-w-md',
  md: 'max-w-lg',
  lg: 'max-w-2xl',
  xl: 'max-w-4xl',
};

export interface ModalProps {
  open: boolean;
  onClose: () => void;
  title: string;
  description?: ReactNode;
  children?: ReactNode;
  footer?: ReactNode;
  size?: keyof typeof widths;
  /** Open the phone keyboard at once and keep it open until the box closes. */
  keepKeyboard?: boolean;
}

export function Modal({
  open,
  onClose,
  title,
  description,
  children,
  footer,
  size = 'md',
  keepKeyboard = false,
}: ModalProps) {
  const panelRef = useRef<HTMLDivElement>(null);
  // Kept in a ref so the effect below depends only on `open`. `onClose` is a
  // fresh function on every parent render: when the effect listed it, typing a
  // character re-ran the effect and its focus timer stole focus back to the
  // panel, which closes the phone keyboard after the first digit.
  const onCloseRef = useRef(onClose);
  // The last text box that had focus, so a class picker can hand focus back
  // and the phone keyboard comes up again.
  const lastFieldRef = useRef<HTMLInputElement | HTMLTextAreaElement | null>(null);

  // The panel slides up as it opens and folds back down as it closes, so the
  // box never pops in or out.
  const [visible, setVisible] = useState(open);
  const [closing, setClosing] = useState(false);

  useEffect(() => {
    onCloseRef.current = onClose;
  }, [onClose]);

  useEffect(() => {
    if (open) {
      setVisible(true);
      setClosing(false);
      return;
    }
    if (!visible) return;
    setClosing(true);
    const timer = window.setTimeout(() => {
      setVisible(false);
      setClosing(false);
    }, 240);
    return () => window.clearTimeout(timer);
  }, [open, visible]);

  useEffect(() => {
    if (!visible) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.stopPropagation();
        onCloseRef.current();
      }
    };
    document.addEventListener('keydown', onKeyDown);
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    // With keepKeyboard the first text box takes focus, so the phone keyboard
    // opens with the box and stays until Cancel or Save. Other boxes focus the
    // panel itself, never a text box, so the keyboard waits for a tap.
    const timer = window.setTimeout(() => {
      const panel = panelRef.current;
      if (!panel) return;
      const active = document.activeElement;
      // Never pull focus out of a field the tutor already tapped.
      if (active && active !== panel && panel.contains(active)) return;
      if (keepKeyboard) {
        const field = panel.querySelector<HTMLInputElement | HTMLTextAreaElement>(
          'input:not([type="hidden"]), textarea',
        );
        if (field) {
          field.focus({ preventScroll: true });
          return;
        }
      }
      panel.focus({ preventScroll: true });
    }, 30);
    return () => {
      document.removeEventListener('keydown', onKeyDown);
      document.body.style.overflow = previousOverflow;
      window.clearTimeout(timer);
    };
  }, [visible, keepKeyboard]);

  if (!visible) return null;

  return createPortal(
    <div className="fixed inset-0 z-50 flex items-end justify-center p-0 sm:items-center sm:p-4">
      <div
        className={clsx(
          // No backdrop blur: a blurred overlay must be re-blurred on every
          // frame while it fades, which makes the popup lag on a phone.
          'absolute inset-0 bg-[#06201a]/40',
          closing ? 'overlay-out' : 'overlay-in',
        )}
        onClick={onClose}
        aria-hidden
      />
      <div
        ref={panelRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby="modal-title"
        tabIndex={-1}
        className={clsx(
          'glass-strong relative z-10 flex max-h-[92vh] w-full flex-col overflow-hidden rounded-t-[26px] border border-line bg-surface/85 shadow-2xl focus:outline-none focus-visible:outline-none sm:rounded-2xl',
          widths[size],
          closing ? 'sheet-out' : 'sheet-in',
        )}
      >
        <div className="flex items-start justify-between gap-4 border-b border-line px-5 py-4">
          <div>
            <h2 id="modal-title" className="text-base font-semibold text-ink">
              {title}
            </h2>
            {description ? <p className="mt-1 text-sm text-muted">{description}</p> : null}
          </div>
          <button
            type="button"
            onPointerDown={(event) => {
              // Keep focus in the text box until the click runs, so the phone
              // keyboard does not resize the sheet under the finger.
              if (keepKeyboard) event.preventDefault();
            }}
            onClick={onClose}
            className="rounded-md p-1 text-muted transition-colors hover:bg-neutral-100 hover:text-ink"
            aria-label="Close dialog"
          >
            <X className="size-4.5" aria-hidden />
          </button>
        </div>
        <div
          className="min-h-0 flex-1 overflow-y-auto px-5 py-4"
          onPointerDown={(event) => {
            const target = event.target as HTMLElement;
            if (keepKeyboard) {
              // Only the header and the footer buttons let the keyboard down.
              // A tap on any other part of the box keeps focus in the hour box.
              if (target.closest('input, textarea, select')) return;
              event.preventDefault();
              return;
            }
            // A tap on anything that is not a text box closes the phone
            // keyboard, so buttons and choices stay visible.
            if (target.closest('input, textarea, select')) return;
            const active = document.activeElement;
            if (active instanceof HTMLInputElement || active instanceof HTMLTextAreaElement) {
              active.blur();
            }
          }}
          onFocusCapture={(event) => {
            const target = event.target;
            if (target instanceof HTMLInputElement || target instanceof HTMLTextAreaElement) {
              lastFieldRef.current = target;
            }
          }}
          onChangeCapture={(event) => {
            if (!keepKeyboard) return;
            if (!(event.target instanceof HTMLSelectElement)) return;
            // A native picker closes the keyboard while it is open. After a
            // class is chosen, hand focus back to the hour box.
            const field = lastFieldRef.current;
            window.setTimeout(() => {
              if (field && field.isConnected) field.focus({ preventScroll: true });
            }, 120);
          }}
        >
          {children}
        </div>
        {footer ? (
          <div
            className="flex flex-wrap items-center justify-end gap-2 border-t border-line bg-neutral-50/60 px-5 py-3"
            onPointerDown={(event) => {
              // Cancel and Save/Add act on the first tap: keep focus in the text
              // box until the click runs, so the keyboard does not jump down
              // and move the button away from the finger.
              if (keepKeyboard) event.preventDefault();
            }}
          >
            {footer}
          </div>
        ) : null}
      </div>
    </div>,
    document.body,
  );
}
