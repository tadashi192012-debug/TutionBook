import { useCallback, useEffect, useMemo, useState, type FormEvent } from 'react';
import { ArrowRight, Check, Loader2, RefreshCw, Share2, WifiOff } from 'lucide-react';
import clsx from 'clsx';
import { SlideToContinue } from '../components/ui/SlideToContinue';
import { Field } from '../components/ui/Field';
import { fetchPortal, type Portal } from '../lib/portal';
import { submitIntake, INTAKE_NAME_MAX } from '../lib/intake';
import { explainCloudError } from '../lib/firestore';

type Step = 'welcome' | 'form' | 'thanks';

const EMPTY = { name: '', className: '', batchName: '', phone: '', guardianName: '' };

/**
 * What a student sees after opening the tutor's link (…/Sug03).
 *
 * Three short screens: a welcome, one form, a thank you. Their entry is handed
 * to Firestore once and the tutor's browser collects it; there is no account
 * and nothing else to sign up for.
 */
export default function StudentLink({ code }: { code: string }) {
  const [step, setStep] = useState<Step>('welcome');
  const [portal, setPortal] = useState<Portal | null>(null);
  const [loading, setLoading] = useState(true);
  const [values, setValues] = useState(EMPTY);
  const [errors, setErrors] = useState<Partial<Record<keyof typeof EMPTY, string>>>({});
  const [problem, setProblem] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [submittedName, setSubmittedName] = useState('');
  const [queued, setQueued] = useState(false);
  const [offline, setOffline] = useState(false);
  const [reloadKey, setReloadKey] = useState(0);

  const load = useCallback(() => {
    let active = true;
    setLoading(true);
    fetchPortal(code)
      .then((found) => {
        if (!active) return;
        setPortal(found);
        setOffline(!found && typeof navigator !== 'undefined' && navigator.onLine === false);
      })
      .catch(() => {
        if (!active) return;
        setPortal(null);
        setOffline(true);
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [code]);

  useEffect(() => load(), [load, reloadKey]);

  const set = (patch: Partial<typeof EMPTY>) =>
    setValues((current) => ({ ...current, ...patch }));

  const classOptions = portal?.classes ?? [];
  const batchOptions =
    classOptions.find((row) => row.name === values.className)?.batches ?? [];

  const send = async (event: FormEvent) => {
    event.preventDefault();
    if (busy) return;
    setProblem(null);

    const next: Partial<Record<keyof typeof EMPTY, string>> = {};
    if (values.name.trim().length < 2) next.name = 'Write your name.';
    if (values.name.trim().length > INTAKE_NAME_MAX) {
      next.name = `Keep the name under ${INTAKE_NAME_MAX} characters.`;
    }
    if (!values.className.trim()) {
      next.className = classOptions.length ? 'Choose your class.' : 'Write your class or batch.';
    } else if (batchOptions.length > 0 && !values.batchName) {
      next.batchName = 'Choose your batch.';
    }
    if (values.phone.replace(/\D/g, '').length < 6) next.phone = 'Write a phone number we can reach.';
    setErrors(next);
    if (Object.keys(next).length > 0) return;

    setBusy(true);
    try {
      const outcome = await submitIntake(code, values);
      setQueued(outcome === 'queued');
      setSubmittedName(values.name.trim());
      setStep('thanks');
      setValues(EMPTY);
    } catch (error) {
      setProblem(explainCloudError(error));
    } finally {
      setBusy(false);
    }
  };

  const share = async () => {
    const text = 'TuitionBook keeps a tuition teacher’s students, fees and dues in one place. Try it:';
    const url = window.location.origin;
    try {
      if (navigator.share) {
        await navigator.share({ title: 'TuitionBook', text, url });
        return;
      }
    } catch {
      // A cancelled share is not a failure — fall through to WhatsApp.
    }
    window.open(`https://wa.me/?text=${encodeURIComponent(`${text} ${url}`)}`, '_blank', 'noopener');
  };

  return (
    <div className="flex min-h-full flex-col">
      <div className="mx-auto flex w-full max-w-[460px] flex-1 flex-col px-4 pb-10 pt-6 sm:px-6 sm:pt-10">
        <div className="mb-6 flex items-center justify-center gap-2 text-[13px] font-semibold tracking-[-0.01em] text-ink">
          <span className="grid size-7 place-items-center rounded-lg bg-brand text-[15px] font-bold text-white">
            ৳
          </span>
          TuitionBook
        </div>

        {loading ? (
          <div className="flex flex-1 items-center justify-center py-20 text-muted">
            <Loader2 className="size-5 animate-spin" aria-hidden />
          </div>
        ) : !portal && offline ? (
          <div
            role="alert"
            className="rise-in flex flex-1 flex-col items-center justify-center rounded-2xl border border-line bg-surface p-6 text-center card-shadow sm:p-8"
          >
            <span className="grid size-14 place-items-center rounded-full border border-brand/25 bg-brand-soft text-brand">
              <WifiOff className="size-6" aria-hidden />
            </span>
            <h1 className="mt-4 font-display text-[24px] font-semibold leading-tight tracking-[-0.02em] text-ink">
              Check your internet connection
            </h1>
            <p className="mt-2 max-w-[300px] text-[13px] leading-relaxed text-muted">
              This registration link needs the internet the first time. Connect to the internet
              and tap Reload.
            </p>
            <button
              type="button"
              onClick={() => {
                if (typeof navigator !== 'undefined' && navigator.onLine === false) {
                  window.location.reload();
                  return;
                }
                setReloadKey((key) => key + 1);
              }}
              className="tap mt-5 inline-flex h-11 items-center justify-center gap-2 rounded-full border border-brand/30 bg-brand px-6 text-[13.5px] font-semibold text-[#04231b] shadow-[0_12px_26px_-16px_rgba(16,191,160,0.9)] hover:bg-brand-dark"
            >
              <RefreshCw className="size-4" aria-hidden />
              Reload
            </button>
          </div>
        ) : !portal ? (
          <div className="rise-in rounded-2xl border border-line bg-surface p-6 text-center card-shadow">
            <h1 className="font-display text-[22px] font-semibold text-ink">This link is not active</h1>
            <p className="mt-2 text-[13px] leading-relaxed text-muted">
              Ask your teacher for a new registration link — the code{' '}
              <span className="font-mono text-ink">/{code}</span> is not in use.
            </p>
            <a
              href="/"
              className="tap mt-5 inline-flex h-11 items-center justify-center rounded-xl bg-brand px-5 text-[13.5px] font-semibold text-white hover:bg-brand-dark"
            >
              Open TuitionBook
            </a>
          </div>
        ) : step === 'welcome' ? (
          <div
            key="welcome"
            className="step-in flex flex-1 flex-col justify-center rounded-2xl border border-line bg-surface p-6 text-center card-shadow sm:p-8"
          >
            <span className="mx-auto grid size-14 place-items-center rounded-full bg-brand-soft text-[22px] font-bold text-brand">
              ৳
            </span>
            <h1 className="mt-4 font-display text-[27px] font-semibold leading-tight tracking-[-0.02em] text-ink">
              Welcome to TuitionBook
            </h1>
            <p className="mx-auto mt-2 max-w-[320px] text-[13.5px] leading-relaxed text-muted">
              {portal.coaching ? (
                <>
                  You are joining <span className="font-medium text-ink">{portal.coaching}</span>
                  {portal.teacher ? (
                    <>
                      {' '}
                      by <span className="font-medium text-ink">{portal.teacher}</span>
                    </>
                  ) : null}
                  .
                </>
              ) : (
                'Your teacher has invited you to register.'
              )}{' '}
              One short form, then you are done.
            </p>

            {portal.fromClass || portal.timing ? (
              <p className="mx-auto mt-3 inline-flex flex-wrap items-center justify-center gap-x-2 gap-y-1 rounded-full border border-brand/20 bg-brand-soft/70 px-3 py-1.5 text-[11.5px] font-medium text-accent">
                {portal.fromClass && portal.toClass ? (
                  <span>
                    {portal.fromClass} – {portal.toClass}
                  </span>
                ) : null}
                {portal.timing ? <span>{portal.timing}</span> : null}
              </p>
            ) : null}

            <div className="mt-7">
              <SlideToContinue
                label="Continue to register"
                hint="Slide the arrow to the right"
                onDone={() => setStep('form')}
              />
            </div>
          </div>
        ) : step === 'form' ? (
          <form
            key="form"
            onSubmit={send}
            className="step-in flex flex-1 flex-col rounded-2xl border border-line bg-surface p-5 card-shadow sm:p-6"
          >
            <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-muted">
              Registering at {portal.coaching || 'your tuition'}
            </p>
            <h1 className="mt-1 font-display text-[24px] font-semibold leading-tight tracking-[-0.02em] text-ink">
              Your details
            </h1>
            <p className="mt-1.5 text-[12.5px] leading-relaxed text-muted">
              Your teacher sees these on this month’s fee list.
            </p>

            <div className="mt-5 space-y-3.5">
              <Field label="Full name" error={errors.name} htmlFor="reg-name">
                <input
                  id="reg-name"
                  className={inputClass}
                  value={values.name}
                  placeholder="Your name"
                  autoComplete="name"
                  maxLength={INTAKE_NAME_MAX + 4}
                  onChange={(event) => set({ name: event.target.value })}
                />
              </Field>

              {classOptions.length > 0 ? (
                <>
                  <Field label="Your class" error={errors.className} htmlFor="reg-class">
                    <select
                      id="reg-class"
                      className={inputClass}
                      value={values.className}
                      onChange={(event) => set({ className: event.target.value, batchName: '' })}
                    >
                      <option value="">Choose your class</option>
                      {classOptions.map((row) => (
                        <option key={row.name} value={row.name}>
                          {row.name}
                        </option>
                      ))}
                    </select>
                  </Field>

                  <Field
                    label="Your batch"
                    hint={
                      batchOptions.length > 0
                        ? 'The time you attend.'
                        : 'Your teacher has not added a batch for this class yet.'
                    }
                    error={errors.batchName}
                    htmlFor="reg-batch"
                  >
                    <select
                      id="reg-batch"
                      className={inputClass}
                      value={values.batchName}
                      disabled={!values.className || batchOptions.length === 0}
                      onChange={(event) => set({ batchName: event.target.value })}
                    >
                      <option value="">
                        {batchOptions.length > 0 ? 'Choose your batch' : 'No batch yet'}
                      </option>
                      {batchOptions.map((name) => (
                        <option key={name} value={name}>
                          {name}
                        </option>
                      ))}
                    </select>
                  </Field>
                </>
              ) : (
                <Field
                  label="Class / batch"
                  hint="For example: Class 9 · evening batch"
                  error={errors.className}
                  htmlFor="reg-class"
                >
                  <input
                    id="reg-class"
                    className={inputClass}
                    value={values.className}
                    placeholder="Class 9 · evening batch"
                    onChange={(event) => set({ className: event.target.value })}
                  />
                </Field>
              )}

              <Field
                label="Phone number"
                hint="Use your WhatsApp number if you have one."
                error={errors.phone}
                htmlFor="reg-phone"
              >
                <input
                  id="reg-phone"
                  className={inputClass}
                  value={values.phone}
                  placeholder="01XXXXXXXXX"
                  inputMode="tel"
                  autoComplete="tel"
                  onChange={(event) => set({ phone: event.target.value })}
                />
              </Field>

              <Field
                label="Parent’s name (optional)"
                hint="Only if it is easy to add."
                htmlFor="reg-parent"
              >
                <input
                  id="reg-parent"
                  className={inputClass}
                  value={values.guardianName}
                  placeholder="Parent’s name"
                  autoComplete="off"
                  onChange={(event) => set({ guardianName: event.target.value })}
                />
              </Field>
            </div>

            {problem ? (
              <p
                role="alert"
                className="mt-4 rounded-xl border border-danger/30 bg-danger-soft px-3 py-2.5 text-[12.5px] leading-snug text-danger"
              >
                {problem}
              </p>
            ) : null}

            <button
              type="submit"
              disabled={busy}
              className={clsx(
                'tap mt-5 flex h-12 w-full items-center justify-center gap-2 rounded-xl border border-brand-dark/20 bg-brand text-[14px] font-semibold text-white',
                'shadow-[0_12px_26px_-14px_rgba(169,88,62,0.9)] hover:bg-brand-dark disabled:opacity-70',
              )}
            >
              {busy ? <Loader2 className="size-4 animate-spin" aria-hidden /> : null}
              Submit
              {busy ? null : <ArrowRight className="size-4" aria-hidden />}
            </button>
          </form>
        ) : (
          <ThankYou
            name={submittedName}
            coaching={portal.coaching}
            queued={queued}
            onShare={share}
          />
        )}

        <p className="mt-auto pt-6 text-center text-[11px] leading-snug text-muted">
          Parents and students can use this page without an account.
        </p>
      </div>
    </div>
  );
}

const inputClass =
  'h-11 w-full rounded-xl border border-line bg-surface px-3 text-[14px] text-ink placeholder:text-neutral-400 shadow-xs transition-colors focus:border-brand focus:outline-none focus:ring-2 focus:ring-brand/15';

const CONFETTI_COLORS = ['#c96442', '#a9583e', '#e2b04a', '#4f7a35', '#c98b62', '#e0d3c2'];

function ThankYou({
  name,
  coaching,
  queued,
  onShare,
}: {
  name: string;
  coaching: string;
  queued: boolean;
  onShare: () => void;
}) {
  const pieces = useMemo(
    () =>
      Array.from({ length: 22 }, (_, index) => ({
        id: index,
        left: (index * 37 + 11) % 100,
        delay: ((index * 13) % 90) / 100,
        drift: ((index * 29) % 80) - 40,
        spin: 180 + ((index * 47) % 320),
        color: CONFETTI_COLORS[index % CONFETTI_COLORS.length],
        round: index % 3 === 0,
        size: 5 + (index % 4),
      })),
    [],
  );

  return (
    <div
      key="thanks"
      className="step-in relative flex flex-1 flex-col items-center overflow-hidden rounded-2xl border border-line bg-surface p-6 text-center card-shadow sm:p-8"
    >
      <div className="pointer-events-none absolute inset-x-0 top-0 h-56 overflow-hidden" aria-hidden>
        {pieces.map((piece) => (
          <span
            key={piece.id}
            className="confetti-piece absolute top-6"
            style={{
              left: `${piece.left}%`,
              width: piece.size,
              height: piece.round ? piece.size : piece.size * 2.2,
              background: piece.color,
              borderRadius: piece.round ? '999px' : '1.5px',
              animationDelay: `${piece.delay}s`,
              ['--drift' as string]: `${piece.drift}px`,
              ['--spin' as string]: `${piece.spin}deg`,
            }}
          />
        ))}
      </div>

      <span className="celebrate-pop relative mt-4 grid size-20 place-items-center rounded-full bg-success-soft text-success">
        <span className="absolute inset-0 animate-ping rounded-full bg-success/10" aria-hidden />
        <Check className="check-draw size-9" strokeWidth={3} aria-hidden />
      </span>

      <h1 className="celebrate-rise mt-5 font-display text-[26px] font-semibold leading-tight tracking-[-0.02em] text-ink">
        Thank you, {name || 'friend'}!
      </h1>
      {queued ? (
        <p
          className="celebrate-rise mx-auto mt-2 max-w-[320px] text-[13.5px] leading-relaxed text-muted"
          style={{ animationDelay: '0.08s' }}
        >
          Your details are saved on this device. They will reach{' '}
          {coaching ? <span className="font-medium text-ink">{coaching}</span> : 'your teacher'}{' '}
          by themselves as soon as you are back online.
        </p>
      ) : (
        <p
          className="celebrate-rise mx-auto mt-2 max-w-[320px] text-[13.5px] leading-relaxed text-muted"
          style={{ animationDelay: '0.08s' }}
        >
          Your details are on their way to{' '}
          {coaching ? <span className="font-medium text-ink">{coaching}</span> : 'your teacher'}. You
          have helped them and the whole class.
        </p>
      )}

      <div
        className="celebrate-rise mt-6 w-full rounded-xl border border-line bg-surface-2 px-4 py-3.5 text-left"
        style={{ animationDelay: '0.16s' }}
      >
        <p className="text-[13px] font-semibold text-ink">Help other teachers too</p>
        <p className="mt-1 text-[12.5px] leading-relaxed text-muted">
          Tell the teachers you know about TuitionBook — fees, dues and reminders in one place, free.
        </p>
        <button
          type="button"
          onClick={onShare}
          className="tap mt-3 flex h-11 w-full items-center justify-center gap-2 rounded-xl border border-brand-dark/20 bg-brand text-[13.5px] font-semibold text-white hover:bg-brand-dark"
        >
          <Share2 className="size-4" aria-hidden />
          Share TuitionBook
        </button>
      </div>

      <a
        href="/"
        className="celebrate-rise mt-5 text-[12.5px] font-medium text-muted underline decoration-line-strong underline-offset-4 hover:text-ink"
        style={{ animationDelay: '0.24s' }}
      >
        What is TuitionBook?
      </a>
    </div>
  );
}
