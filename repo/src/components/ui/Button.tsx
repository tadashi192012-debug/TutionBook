import { forwardRef, type ButtonHTMLAttributes } from 'react';
import clsx from 'clsx';

type Variant = 'primary' | 'secondary' | 'ghost' | 'danger' | 'danger-ghost';
type Size = 'sm' | 'md' | 'icon' | 'icon-sm';

const base =
  'tap inline-flex items-center justify-center gap-1.5 rounded-full font-semibold select-none ' +
  'disabled:cursor-not-allowed disabled:opacity-45 focus-visible:outline-2 focus-visible:outline-offset-2 ' +
  'focus-visible:outline-brand whitespace-nowrap';

/**
 * The one button shape of the app: a full-round pill.
 *
 * Primary is the teal pill with dark-green text and a thin light line along the
 * top edge. Every other variant keeps the same geometry and the same soft
 * shadow, so a row of buttons reads as one material — never an orange glow.
 */
const variants: Record<Variant, string> = {
  primary:
    'bg-brand text-[#04231b] border border-brand/45 ' +
    'shadow-[inset_0_1px_0_rgba(255,255,255,0.55),0_12px_24px_-16px_rgba(16,191,160,0.85)] ' +
    'hover:bg-brand-dark hover:-translate-y-px',
  secondary:
    'bg-surface text-ink border border-line ' +
    'shadow-[inset_0_1px_0_rgba(255,255,255,1),0_10px_22px_-18px_rgba(9,61,45,0.5)] ' +
    'hover:border-line-strong hover:bg-neutral-50',
  ghost: 'text-ink-soft border border-transparent hover:bg-neutral-100 hover:text-ink',
  danger:
    'bg-danger-soft text-danger border border-danger/35 hover:border-danger/60 hover:bg-danger/20',
  'danger-ghost': 'text-danger border border-transparent hover:bg-danger-soft',
};

const sizes: Record<Size, string> = {
  sm: 'h-9 px-3.5 text-[12.5px]',
  md: 'h-10 px-4 text-[13.5px]',
  icon: 'size-10',
  'icon-sm': 'size-8',
};

export interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: Variant;
  size?: Size;
}

export const Button = forwardRef<HTMLButtonElement, ButtonProps>(function Button(
  { variant = 'secondary', size = 'md', className, type = 'button', ...rest },
  ref,
) {
  return (
    <button
      ref={ref}
      type={type}
      className={clsx(base, variants[variant], sizes[size], className)}
      {...rest}
    />
  );
});
