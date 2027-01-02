import { useEffect, useState, type FormEvent } from 'react';
import { createPortal } from 'react-dom';
import {
  GoogleAuthProvider,
  createUserWithEmailAndPassword,
  signInWithEmailAndPassword,
  signInWithPopup,
  updateProfile,
} from 'firebase/auth';
import { ArrowLeft, ArrowRight, Loader2, Lock, Mail, Plus, X } from 'lucide-react';
import { useLiveQuery } from 'dexie-react-hooks';
import clsx from 'clsx';
import { auth } from '../../lib/firebase';
import { readAccount, saveAccount } from '../../lib/account';
import { saveTeacher } from '../../lib/teachers';
import { saveSettings } from '../../lib/repo';
import { parseMoney } from '../../lib/money';
import { classFeeKey, readClassFees, saveClassFees } from '../../lib/classFees';
import { ClassFeeSetup } from '../classes/ClassFeeSetup';
import { BatchModal } from '../classes/QuickAddModals';
import { db } from '../../lib/db';
import { beginSetup } from '../../lib/setupMode';
import {
  applyTeachingPlan,
  GRADE_OPTIONS,
  planClassNames,
  writeTeachingPlan,
  type TeachingPlan,
} from '../../lib/teaching';

/** Firebase itself refuses anything shorter than six characters. */
const MIN_PASSWORD = 6;

type Step = 'details' | 'classes' | 'fees' | 'batches' | 'auth';
type Mode = 'signup' | 'signin';

type FieldName = 'institute' | 'tutor' | 'phone' | 'email' | 'password' | 'confirm';

type Errors = Partial<Record<FieldName, string>>;

const EMPTY = {
  institute: '',
  tutor: '',
  phone: '',
  altPhone: '',
  fromClass: 'Class 3',
  toClass: 'Class 10',
  startTime: '16:00',
  endTime: '21:00',
  email: '',
  password: '',
  confirm: '',
};

/** True when the Firebase project itself cannot accept accounts yet. */
function isProjectProblem(error: unknown): boolean {
  const code = (error as { code?: string } | null)?.code ?? '';
  return code === 'auth/operation-not-allowed' || code === 'auth/configuration-not-found';
}

function explain(error: unknown): string {
  const code = (error as { code?: string } | null)?.code ?? '';
  switch (code) {
    case 'auth/email-already-in-use':
      return 'This email already has an account. Use “Already have an account” below to sign in.';
    case 'auth/invalid-email':
      return 'That email does not look right.';
    case 'auth/weak-password':
      return `Use at least ${MIN_PASSWORD} characters for the password.`;
    case 'auth/network-request-failed':
      return 'No internet right now. Check the connection and try again.';
    case 'auth/operation-not-allowed':
      return 'This sign-in method is switched off for the project. In Firebase → Authentication → Sign-in method, turn on Email/Password and Google, then try again.';
    case 'auth/configuration-not-found':
      return 'Sign-in is not switched on for this Firebase project yet. Open Firebase Console → Authentication → Get started, then enable Email/Password and Google, and try again here.';
    case 'auth/invalid-credential':
    case 'auth/wrong-password':
    case 'auth/user-not-found':
      return 'That email or password is not right. Try again.';
    case 'auth/too-many-requests':
      return 'Too many tries. Wait a minute, then try again.';
    case 'auth/popup-blocked':
      return 'The browser blocked the Google window. Allow pop-ups for this site, then press Google again.';
    case 'auth/popup-closed-by-user':
    case 'auth/cancelled-popup-request':
      return 'The Google window was closed before finishing. Try again.';
    case 'auth/unauthorized-domain':
      return 'This web address is not allowed for Google sign-in yet. Add it in Firebase → Authentication → Settings → Authorized domains.';
    case 'auth/account-exists-with-different-credential':
      return 'That email already signed up another way. Sign in with email and password instead.';
    default:
      return 'Could not finish just now. Check your internet and try again.';
  }
}

/**
 * Setup, in two steps: the account first, then the book itself. Student, fee
 * and payment records never leave this device.
 */
export function AccountSetup({
  onDone,
  startAtSignIn = false,
  authFirst = false,
  welcome = false,
  openEmail = false,
  onBack,
  bookOnly = false,
}: {
  onDone: () => void;
  /** Opens straight on sign-in for a teacher who already has an account. */
  startAtSignIn?: boolean;
  /**
   * Sign in first, then fill the book in. This is the order the welcome screen
   * asks for: the account is created before the tuition details.
   */
  authFirst?: boolean;
  /**
   * The front door: the welcome page itself, with the sign-in on it. Google
   * signs straight in and email slides up from the bottom, so the book starts
   * without a second copy of this screen.
   */
  welcome?: boolean;
  /** Opens the email form straight away (the welcome screen's email button). */
  openEmail?: boolean;
  /** Leaves setup entirely, back to the welcome screen. */
  onBack?: () => void;
  /** Only collect the book details; skip the account step. */
  bookOnly?: boolean;
}) {
  const [step, setStep] = useState<Step>(
    authFirst || welcome || startAtSignIn ? 'auth' : 'details',
  );
  const [mode, setMode] = useState<Mode>(startAtSignIn ? 'signin' : 'signup');
  const [emailOpen, setEmailOpen] = useState(openEmail || startAtSignIn);
  const [values, setValues] = useState(EMPTY);
  const [errors, setErrors] = useState<Errors>({});
  const [problem, setProblem] = useState<string | null>(null);
  const [projectProblem, setProjectProblem] = useState(false);
  const [busy, setBusy] = useState<'google' | 'email' | null>(null);
  const [extra, setExtra] = useState('');
  const [extras, setExtras] = useState<string[]>([]);
  const [planError, setPlanError] = useState<string | null>(null);
  const [planBusy, setPlanBusy] = useState(false);
  const [fees, setFees] = useState<Record<string, string>>({});
  const [feesError, setFeesError] = useState<string | null>(null);

  // The setup takes the top bar while any of its steps is open.
  useEffect(() => beginSetup(), []);

  const set = (patch: Partial<typeof EMPTY>) => {
    setValues((current) => ({ ...current, ...patch }));
  };

  /** Step one: the tuition's own details. Nothing leaves the device. */
  const submitDetails = (event: FormEvent) => {
    event.preventDefault();
    const next: Errors = {};
    if (values.institute.trim().length < 2) next.institute = 'Write your tuition or coaching name.';
    if (values.tutor.trim().length < 2) next.tutor = 'Write your name.';
    if (values.phone.replace(/\D/g, '').length < 6) {
      next.phone = 'Write a phone number parents and students can reach.';
    }
    setErrors(next);
    if (Object.keys(next).length > 0) return;
    setProblem(null);
    setProjectProblem(false);
    setStep('classes');
  };

  /* The classes and the time the tutor teaches. Both ends decide the classes;
     the two times name the batch every class gets. */
  // The class step asks only for the classes. The batch times are added on
  // their own step, so the plan carries no clock time.
  const plan: TeachingPlan = {
    fromClass: values.fromClass,
    toClass: values.toClass,
    startTime: '',
    endTime: '',
    extraClasses: extras,
  };
  const plannedClasses = planClassNames(plan);

  /** The fee page: every class gets a box, filled with what was saved before. */
  const openFees = () => {
    const saved = readClassFees();
    const next: Record<string, string> = {};
    for (const name of plannedClasses) {
      const fee = saved[classFeeKey(name)];
      next[name] = fee ? String(fee) : '';
    }
    setFees(next);
    setFeesError(null);
    setPlanError(null);
    setStep('fees');
  };

  /** Saved once, used for every student who joins that class from now on. */
  const submitFees = () => {
    const entries = plannedClasses.map((name) => ({ name, fee: parseMoney(fees[name] ?? '') }));
    const filled = entries.filter((entry) => entry.fee > 0);
    if (filled.length === 0) {
      setFeesError('Enter a fee for at least one class.');
      return;
    }
    saveClassFees(entries);
    void saveSettings({ defaultFee: filled[0].fee }).catch(() => {
      // The fees are saved; settings can be fixed on the settings page.
    });
    setFeesError(null);
    setStep('batches');
  };

  const addExtraClass = () => {
    const typed = extra.trim();
    if (!typed) return;
    const label = /^\d+$/.test(typed) ? `Class ${typed}` : typed;
    if (plannedClasses.some((name) => name.toLowerCase() === label.toLowerCase())) {
      setPlanError(`“${label}” is already in your list.`);
      return;
    }
    setExtras((list) => [...list, label]);
    setExtra('');
    setPlanError(null);
  };

  /** Step two: add the classes and batches, then keep them for the shared link. */
  const submitClasses = async () => {
    if (planBusy) return;
    setPlanError(null);
    setPlanBusy(true);
    try {
      await applyTeachingPlan(plan);
      try {
        await saveSettings({
          instituteName: values.institute.trim(),
          tutorName: values.tutor.trim(),
          phone: values.phone.trim(),
          altPhone: values.altPhone.trim(),
        });
      } catch {
        // The classes are already saved; settings can be fixed on the page.
      }
      setProblem(null);
      setProjectProblem(false);
      openFees();
    } catch (error) {
      setPlanError(error instanceof Error ? error.message : 'Could not save your classes.');
    } finally {
      setPlanBusy(false);
    }
  };

  const finish = async (
    account: { uid: string; email: string; name: string },
    keepSettings: boolean,
    source: 'signup' | 'signin' | 'google' = 'signin',
  ) => {
    saveAccount({
      uid: account.uid,
      email: account.email,
      name: account.name,
      institute: keepSettings ? values.institute.trim() : '',
      createdAt: Date.now(),
    });

    // Teacher details for the owner dashboard, saved quietly in the background.
    const bookReady = keepSettings && !authFirst && !welcome;
    const teacher: Parameters<typeof saveTeacher>[0] = {
      uid: account.uid,
      email: account.email,
      source,
    };
    if (account.name.trim()) teacher.name = account.name.trim();
    if (source !== 'signin') teacher.createdAt = Date.now();
    if (bookReady) {
      teacher.institute = values.institute.trim();
      teacher.phone = values.phone.trim();
      teacher.altPhone = values.altPhone.trim();
      teacher.classes = plannedClasses;
      teacher.classCount = plannedClasses.length;
    }
    saveTeacher(teacher);

    if (keepSettings) {
      try {
        void saveSettings({
          instituteName: values.institute.trim(),
          tutorName: values.tutor.trim(),
          phone: values.phone.trim(),
          altPhone: values.altPhone.trim(),
        });
      } catch {
        // A storage failure must not throw away a created account.
      }
    }

    if (!authFirst && !bookOnly) {
      // The book details are complete by the time the account is saved.
      writeTeachingPlan(plan);
    }

    if (authFirst || bookOnly) {
      // Signing in (or making an account) lands on home. The book itself is
      // built later, only when the tutor opens Add students — never here.
      onDone();
      return;
    }

    onDone();
  };

  const withGoogle = async () => {
    if (busy) return;
    setProblem(null);
    if (!auth) {
      setProblem('Sign-in is not set up in this build. Ask for a new version.');
      return;
    }
    setBusy('google');
    try {
      const provider = new GoogleAuthProvider();
      provider.setCustomParameters({ prompt: 'select_account' });
      // A popup keeps the sign-in on this page, so there is no redirect state
      // to lose and no "missing initial state" error. The account note is
      // saved here and the dashboard opens straight after.
      const credential = await signInWithPopup(auth, provider);
      const user = credential.user;
      if (authFirst || welcome) {
        // Sign in first, details come later: save only the account note.
        const existing = readAccount();
        const googleName = user.displayName || existing?.name || 'Teacher';
        saveAccount({
          uid: user.uid,
          email: user.email ?? '',
          name: googleName,
          institute: existing?.institute ?? '',
          createdAt: existing?.createdAt ?? Date.now(),
        });
        saveTeacher({
          uid: user.uid,
          email: user.email ?? '',
          name: googleName,
          institute: existing?.institute || undefined,
          source: 'google',
          createdAt: Date.now(),
        });
        setBusy(null);
        onDone();
      } else {
        setBusy(null);
        await finish(
          {
            uid: user.uid,
            email: user.email ?? '',
            name: user.displayName ?? values.tutor.trim() ?? 'Teacher',
          },
          true,
          'google',
        );
      }
    } catch (error) {
      setProjectProblem(isProjectProblem(error));
      setProblem(explain(error));
    } finally {
      setBusy(null);
    }
  };

  const withEmail = async (event: FormEvent) => {
    event.preventDefault();
    if (busy) return;
    setProblem(null);

    const email = values.email.trim();
    const next: Errors = {};

    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      next.email = 'Write a full email, like you@example.com.';
    }
    if (values.password.length < MIN_PASSWORD) {
      next.password = `Use at least ${MIN_PASSWORD} characters.`;
    }
    if (mode === 'signup' && values.confirm !== values.password) {
      next.confirm = 'The two passwords are not the same.';
    }

    setErrors(next);
    if (Object.keys(next).length > 0) return;

    if (!auth) {
      setProblem('Sign-in is not set up in this build. Ask for a new version.');
      return;
    }

    setBusy('email');
    try {
      if (mode === 'signup') {
        const credential = await createUserWithEmailAndPassword(auth, email, values.password);
        const name = values.tutor.trim();
        try {
          await updateProfile(credential.user, { displayName: name });
        } catch {
          // The name is optional on the account; it is already saved locally.
        }
        await finish({ uid: credential.user.uid, email, name }, true, 'signup');
      } else {
        const credential = await signInWithEmailAndPassword(auth, email, values.password);
        await finish(
          {
            uid: credential.user.uid,
            email,
            name: credential.user.displayName ?? values.tutor.trim(),
          },
          false,
          'signin',
        );
      }
    } catch (error) {
      setProjectProblem(isProjectProblem(error));
      setProblem(explain(error));
    } finally {
      setBusy(null);
    }
  };

  const inputClass =
    'h-11 w-full rounded-xl border border-line bg-canvas/35 px-3 text-[14px] text-ink placeholder:text-neutral-400 transition-colors focus:border-brand/70 focus:outline-none';

  /** One email form, used by the sheet at the front door and by the account step. */
  const emailForm = (
    <form onSubmit={withEmail} className="space-y-3">
      <Field label="Email" error={errors.email} htmlFor="setup-email">
        <input
          id="setup-email"
          className={inputClass}
          type="email"
          value={values.email}
          placeholder="you@example.com"
          autoComplete="email"
          autoCapitalize="none"
          spellCheck={false}
          onChange={(event) => set({ email: event.target.value })}
        />
      </Field>

      <Field
        label="Password"
        error={errors.password}
        hint={
          mode === 'signup'
            ? `At least ${MIN_PASSWORD} characters. Letters and numbers are enough.`
            : undefined
        }
        htmlFor="setup-password"
      >
        <input
          id="setup-password"
          className={inputClass}
          type="password"
          value={values.password}
          placeholder="Your password"
          autoComplete={mode === 'signup' ? 'new-password' : 'current-password'}
          onChange={(event) => set({ password: event.target.value })}
        />
      </Field>

      {mode === 'signup' ? (
        <Field label="Repeat the password" error={errors.confirm} htmlFor="setup-confirm">
          <input
            id="setup-confirm"
            className={inputClass}
            type="password"
            value={values.confirm}
            placeholder="Same password again"
            autoComplete="new-password"
            onChange={(event) => set({ confirm: event.target.value })}
          />
        </Field>
      ) : null}

      {problem ? (
        <p
          role="alert"
          className="rounded-xl border border-danger/30 bg-danger-soft px-3 py-2.5 text-[12.5px] leading-snug text-danger"
        >
          {problem}
        </p>
      ) : null}

      <button
        type="submit"
        disabled={busy !== null}
        className={clsx(
                      'tap flex h-12 w-full items-center justify-center gap-2 rounded-full border border-brand/45 bg-brand text-[14px] font-semibold text-[#04231b]',
          'shadow-[inset_0_1px_0_rgba(255,255,255,0.55),0_12px_26px_-16px_rgba(16,191,160,0.9)] hover:bg-brand-dark disabled:opacity-70',
        )}
      >
        {busy === 'email' ? <Loader2 className="size-4 animate-spin" aria-hidden /> : null}
        {mode === 'signup' ? 'Make my account' : 'Sign in'}
        {busy === null ? <ArrowRight className="size-4" aria-hidden /> : null}
      </button>

      <button
        type="button"
        onClick={() => {
          setMode(mode === 'signup' ? 'signin' : 'signup');
          setErrors({});
          setProblem(null);
          setProjectProblem(false);
        }}
        className="mx-auto block text-[12.5px] font-medium text-muted underline decoration-line-strong underline-offset-4 hover:text-ink"
      >
        {mode === 'signup'
          ? 'Already have an account — sign in'
          : 'I am new here — make an account'}
      </button>
    </form>
  );

  /* The front door: title, description, then the two buttons at the bottom. */
  if (welcome && step === 'auth') {
    return (
      <>
        <div className="flex flex-1 flex-col">
          <div className="pt-2 text-center">
            <h1 className="rise-in font-headline text-[clamp(34px,9.5vw,46px)] font-semibold leading-[1.04] tracking-[-0.025em] text-ink">
              Welcome to TuitionMark
            </h1>
            <p
              className="rise-in mx-auto mt-4 max-w-[318px] text-[13.5px] leading-relaxed text-muted"
              style={{ animationDelay: '0.08s' }}
            >
              Students, monthly fees and dues in one calm place — private, and kept on this
              device.
            </p>
          </div>

          <div className="rise-in mt-auto space-y-3 pt-10" style={{ animationDelay: '0.14s' }}>
            <button
              type="button"
              onClick={() => void withGoogle()}
              disabled={busy !== null}
              className="tap glass-shine flex h-[52px] w-full items-center justify-center gap-2.5 rounded-full border text-[14.5px] font-semibold text-ink disabled:opacity-70"
            >
              {busy === 'google' ? (
                <Loader2 className="size-4 animate-spin" aria-hidden />
              ) : (
                <GoogleMark />
              )}
              Continue with Google
            </button>

            <button
              type="button"
              onClick={() => {
                setProblem(null);
                setEmailOpen(true);
              }}
              className="tap glass-shine flex h-[52px] w-full items-center justify-center gap-2.5 rounded-full border text-[14.5px] font-semibold text-ink"
            >
              <Mail className="size-4" aria-hidden />
              Continue with email
            </button>

            {problem && !emailOpen ? (
              <p
                role="alert"
                className="rounded-xl border border-danger/30 bg-danger-soft px-3 py-2.5 text-[12.5px] leading-snug text-danger"
              >
                {problem}
              </p>
            ) : null}

            <p className="pt-1 text-center text-[11px] leading-snug text-muted">
              Your students and payments stay in this browser.
            </p>
          </div>
        </div>

        {emailOpen ? (
          <div className="fixed inset-0 z-[70] flex items-end justify-center">
            <button
              type="button"
              aria-label="Close the email form"
              onClick={() => setEmailOpen(false)}
              className="sheet-fade absolute inset-0 cursor-default bg-[#04120b]/70"
            />
            <div
              role="dialog"
              aria-modal="true"
              aria-label="Continue with email"
              className="sheet-up relative max-h-[92vh] w-full max-w-[430px] overflow-y-auto rounded-t-[28px] border border-line bg-white px-5 pb-7 pt-3 shadow-[0_-24px_70px_-24px_rgba(0,0,0,0.95)]"
            >
              <div className="mx-auto h-1.5 w-11 rounded-full bg-white/25" aria-hidden />
              <div className="mt-4 flex items-center justify-between gap-3">
                <div>
                  <p className="text-[10.5px] font-bold uppercase tracking-[0.18em] text-brand">
                    TuitionMark
                  </p>
                  <p className="mt-1 font-display text-[21px] font-semibold leading-tight tracking-[-0.02em] text-ink">
                    {mode === 'signup' ? 'Create your account' : 'Welcome back'}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setEmailOpen(false)}
                  aria-label="Close"
                  className="tap grid size-9 shrink-0 place-items-center rounded-full border border-line bg-surface text-muted hover:text-ink"
                >
                  <X className="size-4" aria-hidden />
                </button>
              </div>
              <div className="mt-4">{emailForm}</div>
            </div>
          </div>
        ) : null}
      </>
    );
  }

  if (step === 'details') {
    return (
      <>
        <SetupHeader percent={25} title="1st Make your own Book" onBack={() => onBack?.()} />
        <form onSubmit={submitDetails} className="step-slide-in flex w-full flex-col text-left pt-20">
        {authFirst || bookOnly ? null : (
          <button
            type="button"
            onClick={() => {
              setMode('signin');
              setEmailOpen(true);
              setErrors({});
              setProblem(null);
              setStep('auth');
            }}
            className="mb-5 ml-auto inline-flex items-center gap-1.5 rounded-full border border-line bg-surface px-3 py-1.5 text-[11.5px] font-semibold text-ink-soft shadow-xs hover:border-brand/40 hover:text-brand"
          >
            Already have an account
            <ArrowRight className="size-3" aria-hidden />
          </button>
        )}

        <p className="mx-auto mt-2 max-w-[340px] rounded-2xl border border-brand/30 bg-brand-soft px-4 py-2.5 text-center text-[14px] font-semibold leading-relaxed text-ink">
          Fill in your details below. They appear on receipts and reminders, so parents know who
          to contact.
        </p>

        <div className="mt-6 space-y-3">
          <SetupBox
            title="Teacher name"
            htmlFor="setup-tutor"
            error={errors.tutor}
            hint="The name your students know you by."
          >
            <input
              id="setup-tutor"
              className={boxInputClass}
              value={values.tutor}
              placeholder="e.g. Rakib Sir"
              autoComplete="name"
              onChange={(event) => set({ tutor: event.target.value })}
            />
          </SetupBox>

          <SetupBox
            title="Coaching name"
            htmlFor="setup-institute"
            error={errors.institute}
            hint="Your tuition or coaching centre."
          >
            <input
              id="setup-institute"
              className={boxInputClass}
              value={values.institute}
              placeholder="e.g. Ustad Tutoring Centre"
              autoComplete="organization"
              onChange={(event) => set({ institute: event.target.value })}
            />
          </SetupBox>

          <SetupBox
            title="Phone number"
            htmlFor="setup-phone"
            error={errors.phone}
            hint="Parents and students reach you here."
          >
            <input
              id="setup-phone"
              className={boxInputClass}
              value={values.phone}
              placeholder="01XXXXXXXXX"
              inputMode="tel"
              autoComplete="tel"
              onChange={(event) => set({ phone: event.target.value })}
            />
          </SetupBox>

          <SetupBox
            title="Alternate phone"
            htmlFor="setup-alt-phone"
            optional
            hint="A second number, if you have one."
          >
            <input
              id="setup-alt-phone"
              className={boxInputClass}
              value={values.altPhone}
              placeholder="01XXXXXXXXX"
              inputMode="tel"
              onChange={(event) => set({ altPhone: event.target.value })}
            />
          </SetupBox>
        </div>

        <button
          type="submit"
          className={clsx(
            'tap mt-6 flex h-12 w-full items-center justify-center gap-2 rounded-full border border-brand/45 bg-brand text-[14px] font-semibold text-[#04231b]',
            'shadow-[inset_0_1px_0_rgba(255,255,255,0.55),0_12px_26px_-16px_rgba(16,191,160,0.9)] hover:bg-brand-dark',
          )}
        >
          Next
          <ArrowRight className="size-4" aria-hidden />
        </button>

        </form>
      </>
    );
  }

  if (step === 'classes') {
    return (
      <>
        <SetupHeader
          percent={50}
          title="Your classes"
          onBack={() => {
            setStep('details');
            setPlanError(null);
          }}
        />
        <div className="step-slide-in flex w-full flex-col text-left pt-20">

        <p className="mx-auto mt-2 max-w-[340px] text-center text-[13px] leading-relaxed text-muted">
          Pick the first and the last class you teach. The grades in between are added for you.
        </p>

        <div className="mt-6 grid grid-cols-2 gap-3">
          <Field label="From class" htmlFor="setup-from-class">
            <select
              id="setup-from-class"
              className={inputClass}
              value={values.fromClass}
              onChange={(event) => set({ fromClass: event.target.value })}
            >
              {GRADE_OPTIONS.map((name) => (
                <option key={name} value={name}>
                  {name}
                </option>
              ))}
            </select>
          </Field>
          <Field label="To class" htmlFor="setup-to-class">
            <select
              id="setup-to-class"
              className={inputClass}
              value={values.toClass}
              onChange={(event) => set({ toClass: event.target.value })}
            >
              {GRADE_OPTIONS.map((name) => (
                <option key={name} value={name}>
                  {name}
                </option>
              ))}
            </select>
          </Field>
        </div>

        <div className="mt-4 rounded-xl border border-line bg-surface-2/70 p-3">
          <p className="text-[12px] font-semibold text-ink-soft">Classes added for you</p>
          <div className="mt-2 flex flex-wrap gap-1.5">
            {plannedClasses.map((name) => (
              <span
                key={name}
                className="rounded-full border border-brand/20 bg-brand-soft px-2.5 py-1 text-[11.5px] font-medium text-accent"
              >
                {name}
              </span>
            ))}
          </div>
          <p className="mt-2 text-[11.5px] leading-snug text-muted">
            A class that already exists is left as it is.
          </p>
        </div>

        <div className="mt-3">
          <Field
            label="Add your own class (optional)"
            hint="A grade number like 12, or any name. Anything already there is not added twice."
            htmlFor="setup-extra-class"
          >
            <div className="flex gap-2">
              <input
                id="setup-extra-class"
                className={inputClass}
                value={extra}
                placeholder="e.g. 12 or HSC"
                onChange={(event) => setExtra(event.target.value)}
                onKeyDown={(event) => {
                  if (event.key === 'Enter') {
                    event.preventDefault();
                    addExtraClass();
                  }
                }}
              />
              <button
                type="button"
                onClick={addExtraClass}
                className="tap h-11 shrink-0 rounded-xl border border-line bg-surface px-3 text-[12.5px] font-semibold text-ink-soft hover:border-brand/40 hover:text-brand"
              >
                Add
              </button>
            </div>
          </Field>
          {extras.length > 0 ? (
            <div className="mt-2 flex flex-wrap gap-1.5">
              {extras.map((name) => (
                <span
                  key={name}
                  className="inline-flex items-center gap-1 rounded-full border border-line bg-surface px-2.5 py-1 text-[11.5px] font-medium text-ink-soft"
                >
                  {name}
                  <button
                    type="button"
                    aria-label={`Remove ${name}`}
                    onClick={() => setExtras((list) => list.filter((item) => item !== name))}
                    className="tap text-muted hover:text-danger"
                  >
                    ×
                  </button>
                </span>
              ))}
            </div>
          ) : null}
        </div>

        {planError ? (
          <p
            role="alert"
            className="mt-3 rounded-xl border border-danger/30 bg-danger-soft px-3 py-2.5 text-[12.5px] leading-snug text-danger"
          >
            {planError}
          </p>
        ) : null}

        <button
          type="button"
          onClick={() => void submitClasses()}
          disabled={planBusy}
          className={clsx(
            'tap mt-6 flex h-12 w-full items-center justify-center gap-2 rounded-full border border-brand/45 bg-brand text-[14px] font-semibold text-[#04231b]',
            'shadow-[inset_0_1px_0_rgba(255,255,255,0.55),0_12px_26px_-16px_rgba(16,191,160,0.9)] hover:bg-brand-dark disabled:opacity-70',
          )}
        >
          {planBusy ? <Loader2 className="size-4 animate-spin" aria-hidden /> : null}
          Continue
          {planBusy ? null : <ArrowRight className="size-4" aria-hidden />}
        </button>
      </div>
      </>
    );
  }

  if (step === 'batches') {
    return (
      <SetupBatches
        names={plannedClasses}
        onBack={() => setStep('fees')}
        onDone={() => {
          if (authFirst || bookOnly) {
            writeTeachingPlan(plan);
            onDone();
            return;
          }
          setStep('auth');
        }}
      />
    );
  }

  if (step === 'fees') {
    return (
      <>
        <SetupHeader
          percent={75}
          title="Set up fees"
          onBack={() => {
            setStep('classes');
            setFeesError(null);
          }}
        />
        <div className="step-slide-in flex w-full flex-col text-left pt-20">

        <p className="mx-auto mt-2 max-w-[330px] text-center text-[13px] leading-relaxed text-muted">
          One fee per class. Type the first one and every class follows — change any class you
          charge differently.
        </p>

        <div className="mt-6">
          <ClassFeeSetup
            names={plannedClasses}
            value={fees}
            onChange={setFees}
            error={feesError}
          />
        </div>

        <p className="mt-2 text-[11.5px] leading-snug text-muted">
          New students get their class fee automatically.
        </p>

        <div className="mt-6">
          <button
            type="button"
            onClick={submitFees}
            className="tap flex h-12 w-full items-center justify-center gap-2 rounded-full border border-brand/45 bg-brand text-[14px] font-semibold text-[#04231b] shadow-[inset_0_1px_0_rgba(255,255,255,0.55),0_12px_26px_-16px_rgba(16,191,160,0.9)] hover:bg-brand-dark"
          >
            Continue
            <ArrowRight className="size-4" aria-hidden />
          </button>
        </div>
      </div>
      </>
    );
  }

  return (
    <div className="step-slide-in flex w-full flex-col text-left pt-16">
      <button
        type="button"
        onClick={() => {
          if (authFirst) {
            onBack?.();
            return;
          }
          setStep(startAtSignIn ? 'details' : 'classes');
          setProblem(null);
          setProjectProblem(false);
          setErrors({});
        }}
        className="mb-4 -ml-1 inline-flex items-center gap-1.5 self-start text-[12.5px] font-medium text-muted hover:text-ink"
      >
        <ArrowLeft className="size-3.5" aria-hidden />
        Back
      </button>

      <h1 className="text-center font-display text-[28px] font-semibold leading-[1.12] tracking-[-0.02em] text-ink sm:text-[30px]">
        Save your account
      </h1>
      <p className="mx-auto mt-2 max-w-[330px] text-center text-[13px] leading-relaxed text-muted">
        {authFirst ? 'One step, then you make your book.' : 'One step, then you are in.'}
      </p>

      <button
        type="button"
        onClick={withGoogle}
        disabled={busy !== null}
        className={clsx(
          'tap mt-6 flex h-12 w-full items-center justify-center gap-2.5 rounded-xl border border-line bg-surface text-[14px] font-semibold text-ink',
          'shadow-xs transition-colors hover:border-line-strong hover:bg-neutral-50 disabled:opacity-70',
        )}
      >
        {busy === 'google' ? (
          <Loader2 className="size-4 animate-spin" aria-hidden />
        ) : (
          <GoogleMark />
        )}
        Continue with Google
      </button>

      <div className="my-4 flex items-center gap-3">
        <span className="h-px flex-1 bg-line" />
        <span className="text-[11px] font-medium uppercase tracking-[0.14em] text-muted">or</span>
        <span className="h-px flex-1 bg-line" />
      </div>

      {emailOpen ? (
        emailForm
      ) : (
        <>
          <button
            type="button"
            onClick={() => {
              setEmailOpen(true);
              setProblem(null);
            }}
            className={clsx(
              'tap flex h-12 w-full items-center justify-center gap-2.5 rounded-xl border border-line bg-surface text-[14px] font-semibold text-ink',
              'shadow-xs transition-colors hover:border-line-strong hover:bg-neutral-50',
            )}
          >
            Continue with email
          </button>

          {problem ? (
            <p
              role="alert"
              className="mt-4 rounded-xl border border-danger/30 bg-danger-soft px-3 py-2.5 text-[12.5px] leading-snug text-danger"
            >
              {problem}
            </p>
          ) : null}
        </>
      )}

      {projectProblem && !emailOpen ? (
        <button
          type="button"
          onClick={() => {
            if (!authFirst && !bookOnly) writeTeachingPlan(plan);
            onDone();
          }}
          className="mx-auto mt-3 text-[12.5px] font-semibold text-accent underline decoration-brand/40 underline-offset-4 hover:text-brand-dark"
        >
          Carry on without an account for now
        </button>
      ) : null}

      <p className="mt-4 flex items-start gap-1.5 text-[11.5px] leading-snug text-muted">
        <Lock className="mt-0.5 size-3.5 shrink-0" aria-hidden />
        <span>
          Students, fees and payments are saved in this browser only. Only your sign-in goes to
          Firebase.
        </span>
      </p>
    </div>
  );
}

export function GoogleMark() {
  return (
    <svg viewBox="0 0 48 48" aria-hidden className="size-4">
      <path
        fill="#EA4335"
        d="M24 9.5c3.5 0 6.6 1.2 9 3.6l6.7-6.7C35.6 2.6 30.2.5 24 .5 14.6.5 6.5 5.8 2.6 13.6l7.8 6.1C12.3 13.7 17.6 9.5 24 9.5Z"
      />
      <path
        fill="#4285F4"
        d="M46.1 24.5c0-1.6-.1-2.8-.4-4.1H24v8.4h12.5c-.3 2.1-1.5 5.2-4.4 7.3l7.6 5.9c4.5-4.1 6.4-10.2 6.4-17.5Z"
      />
      <path
        fill="#FBBC05"
        d="M10.4 28.3a14.6 14.6 0 0 1 0-8.6l-7.8-6.1a23.5 23.5 0 0 0 0 20.8l7.8-6.1Z"
      />
      <path
        fill="#34A853"
        d="M24 47.5c6.2 0 11.5-2 15.3-5.5l-7.6-5.9c-2.1 1.4-4.8 2.4-7.7 2.4-6.4 0-11.7-4.2-13.6-10.2l-7.8 6.1C6.5 42.2 14.6 47.5 24 47.5Z"
      />
    </svg>
  );
}

/** A big titled box: the label sits on top like a book's chapter heading. */
function SetupBox({
  title,
  hint,
  error,
  htmlFor,
  optional = false,
  children,
}: {
  title: string;
  hint?: string;
  error?: string;
  htmlFor: string;
  optional?: boolean;
  children: React.ReactNode;
}) {
  return (
    <div className="rounded-2xl border border-line-strong bg-surface/60 p-3.5 card-shadow transition-colors focus-within:border-brand/60 focus-within:shadow-[0_0_0_3px_rgba(140,233,168,0.13)]">
      <div className="flex items-baseline justify-between gap-2">
        <label
          htmlFor={htmlFor}
          className="text-[11.5px] font-bold uppercase tracking-[0.14em] text-brand"
        >
          {title}
        </label>
        {optional ? (
          <span className="text-[9.5px] font-semibold uppercase tracking-[0.12em] text-muted">
            Optional
          </span>
        ) : null}
      </div>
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

const boxInputClass =
  'h-12 w-full rounded-xl border border-line bg-canvas/35 px-3 text-[15px] text-ink placeholder:text-neutral-400 transition-colors focus:border-brand/70 focus:outline-none';

/**
 * The setup top bar: back on the left, the green percent line on the right —
 * the same place the menu and the month calendar sit on the other pages.
 */
function SetupHeader({ percent, title, onBack }: { percent: number; title?: string; onBack: () => void }) {
  const node = (
    <div className="glass-bar fixed inset-x-0 top-0 z-50 border-b">
      <div className="flex h-[72px] w-full items-center gap-3 px-3 pb-2 pt-3 sm:px-5">
        <button
          type="button"
          onClick={onBack}
          className="tap shrink-0 rounded-xl p-2 text-ink hover:bg-neutral-100"
          aria-label="Back"
        >
          <ArrowLeft className="size-5" aria-hidden />
        </button>
        <div className="flex min-w-0 flex-1 flex-col gap-2">
          {title ? (
            <span className="truncate text-[20px] font-bold leading-tight tracking-[-0.01em] text-ink sm:text-[22px]">
              {title}
            </span>
          ) : null}
          <div
            className="h-2 w-full overflow-hidden rounded-full bg-line"
            role="progressbar"
            aria-valuemin={0}
            aria-valuemax={100}
            aria-valuenow={percent}
            aria-label="Setup progress"
          >
            <div
              className="h-full rounded-full bg-[#76cb00] transition-[width] duration-700 ease-out will-change-[width]"
              style={{ width: `${percent}%` }}
            />
          </div>
        </div>
      </div>
    </div>
  );
  return createPortal(node, document.body);
}

/**
 * The last setup step: one card per class in the range the teacher chose. Every
 * class gets its batches and the same Add batch box as the menu bar, with the
 * class already chosen.
 */
function SetupBatches({
  names,
  onBack,
  onDone,
}: {
  names: string[];
  onBack: () => void;
  onDone: () => void;
}) {
  const classes = useLiveQuery(() => db.classes.toArray(), []) ?? [];
  const batches = useLiveQuery(() => db.batches.toArray(), []) ?? [];
  const [classId, setClassId] = useState<string | null>(null);

  // Only the classes from the chosen range. Older default classes that are
  // still in the browser never show up here.
  const sorted = [...names]
    .sort((a, b) => a.localeCompare(b, undefined, { numeric: true }))
    .flatMap((name) => {
      const row = classes.find(
        (candidate) => candidate.name.trim().toLowerCase() === name.trim().toLowerCase(),
      );
      return row ? [row] : [];
    });

  return (
    <>
      <SetupHeader percent={100} title="Add your batches" onBack={onBack} />
      <div className="step-slide-in flex w-full flex-col text-left pt-20">

      <p className="mx-auto mt-2 max-w-[340px] text-center text-[13px] leading-relaxed text-muted">
        A batch is a time slot inside a class. You can also add batches later from Classes &amp;
        batches.
      </p>

      <div className="mt-5 space-y-2.5">
        {sorted.length === 0 ? (
          <p className="rounded-xl border border-dashed border-line px-3 py-4 text-center text-[12.5px] text-muted">
            No classes yet. Go back and pick your classes.
          </p>
        ) : null}
        {sorted.map((row) => {
          const own = batches.filter((batch) => batch.classId === row.id);
          return (
            <div
              key={row.id}
              className="rounded-2xl border border-line-strong bg-surface/60 p-3.5 card-shadow"
            >
              <div className="flex items-center justify-between gap-2">
                <p className="truncate text-[13.5px] font-semibold text-ink">{row.name}</p>
                <span className="shrink-0 text-[11px] font-semibold text-muted">
                  {own.length} batch{own.length === 1 ? '' : 'es'}
                </span>
              </div>

              {own.length > 0 ? (
                <ul className="mt-2 flex flex-wrap gap-1.5">
                  {own.map((batch) => (
                    <li
                      key={batch.id}
                      className="rounded-full border border-line bg-surface px-2.5 py-1 text-[11.5px] font-medium text-ink-soft"
                    >
                      {batch.name}
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="mt-1.5 text-[11.5px] text-muted">No batch yet.</p>
              )}

              <button
                type="button"
                onClick={() => setClassId(row.id)}
                className="tap mt-2.5 flex h-10 w-full items-center justify-center gap-1.5 rounded-full border border-brand/45 bg-brand text-[12.5px] font-semibold text-[#04231b] shadow-[inset_0_1px_0_rgba(255,255,255,0.55),0_10px_22px_-14px_rgba(16,191,160,0.85)] hover:bg-brand-dark"
              >
                <Plus className="size-3.5" aria-hidden />
                Add batch
              </button>
            </div>
          );
        })}
      </div>

      <div className="mt-5">
        <button
          type="button"
          onClick={onDone}
          className="tap flex h-12 w-full items-center justify-center gap-2 rounded-full border border-brand/45 bg-brand text-[14px] font-semibold text-[#04231b] shadow-[inset_0_1px_0_rgba(255,255,255,0.55),0_12px_26px_-16px_rgba(16,191,160,0.9)] hover:bg-brand-dark"
        >
          Continue
          <ArrowRight className="size-4" aria-hidden />
        </button>
      </div>

      <BatchModal
        key={classId ?? 'none'}
        open={Boolean(classId)}
        onClose={() => setClassId(null)}
        classId={classId ?? ''}
        lockClass
      />
    </div>
      </>
  );
}

function Field({
  label,
  hint,
  error,
  htmlFor,
  children,
}: {
  label: string;
  hint?: string;
  error?: string;
  htmlFor: string;
  children: React.ReactNode;
}) {
  return (
    <div className="rounded-2xl border border-line-strong bg-surface/60 p-3.5 card-shadow transition-colors focus-within:border-brand/60 focus-within:shadow-[0_0_0_3px_rgba(140,233,168,0.13)]">
      <label
        htmlFor={htmlFor}
        className="text-[11.5px] font-bold uppercase tracking-[0.14em] text-brand"
      >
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
