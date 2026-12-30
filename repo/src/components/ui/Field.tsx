import {
  forwardRef,
  useId,
  type InputHTMLAttributes,
  type ReactNode,
  type SelectHTMLAttributes,
  type TextareaHTMLAttributes,
} from 'react';
import clsx from 'clsx';

const control =
  'w-full rounded-xl border border-line bg-canvas/35 px-3 text-[14px] text-ink placeholder:text-neutral-400 ' +
  'transition-colors focus:border-brand/70 focus:outline-none ' +
  'disabled:bg-neutral-50 disabled:text-muted';

export const inputClass = clsx(control, 'h-11');

export const Input = forwardRef<HTMLInputElement, InputHTMLAttributes<HTMLInputElement>>(
  function Input({ className, ...rest }, ref) {
    return <input ref={ref} className={clsx(inputClass, className)} {...rest} />;
  },
);

export const Select = forwardRef<HTMLSelectElement, SelectHTMLAttributes<HTMLSelectElement>>(
  function Select({ className, children, ...rest }, ref) {
    return (
      <select ref={ref} className={clsx(inputClass, 'pr-8', className)} {...rest}>
        {children}
      </select>
    );
  },
);

export const Textarea = forwardRef<HTMLTextAreaElement, TextareaHTMLAttributes<HTMLTextAreaElement>>(
  function Textarea({ className, ...rest }, ref) {
    return <textarea ref={ref} className={clsx(control, 'py-2', className)} {...rest} />;
  },
);

interface FieldProps {
  label: string;
  hint?: string;
  error?: string;
  children?: ReactNode;
  htmlFor?: string;
  className?: string;
}

export function Field({ label, hint, error, children, htmlFor, className }: FieldProps) {
  return (
    <div
      className={clsx(
        'rounded-2xl border border-line-strong bg-surface/60 p-3.5 card-shadow transition-colors focus-within:border-brand/60 focus-within:shadow-[0_0_0_3px_rgba(140,233,168,0.13)]',
        className,
      )}
    >
      <label htmlFor={htmlFor} className="text-[11.5px] font-bold uppercase tracking-[0.14em] text-brand">
        {label}
      </label>
      <div className="mt-2">{children}</div>
      {error ? (
        <p className="mt-1.5 text-[11.5px] leading-snug text-danger" role="alert">
          {error}
        </p>
      ) : hint ? (
        <p className="mt-1.5 text-[11.5px] leading-snug text-muted">{hint}</p>
      ) : null}
    </div>
  );
}

/** Field + control in one, with a generated id. */
export function TextField({
  label,
  hint,
  error,
  className,
  inputClassName,
  ...rest
}: InputHTMLAttributes<HTMLInputElement> & {
  label: string;
  hint?: string;
  error?: string;
  inputClassName?: string;
}) {
  const id = useId();
  return (
    <Field label={label} hint={hint} error={error} htmlFor={id} className={className}>
      <Input id={id} className={inputClassName} aria-invalid={Boolean(error)} {...rest} />
    </Field>
  );
}

export function SelectField({
  label,
  hint,
  error,
  className,
  children,
  ...rest
}: SelectHTMLAttributes<HTMLSelectElement> & {
  label: string;
  hint?: string;
  error?: string;
}) {
  const id = useId();
  return (
    <Field label={label} hint={hint} error={error} htmlFor={id} className={className}>
      <Select id={id} aria-invalid={Boolean(error)} {...rest}>
        {children}
      </Select>
    </Field>
  );
}
