import { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { ChevronRight } from 'lucide-react';
import clsx from 'clsx';
import { asset } from '../../lib/assets';

type Step = {
  image: string;
  title: string;
  description: string;
};

const STEPS: Step[] = [
  {
    image: asset('/intro/home.webp'),
    title: 'Clean dashboard',
    description: 'See who paid and who is due at a glance.',
  },
  {
    image: asset('/intro/add-students.webp'),
    title: 'Add students by sharing link',
    description: 'Share a link or add students by hand.',
  },
  {
    image: asset('/intro/exam-marks.webp'),
    title: 'Save exam mark',
    description: 'Track daily, monthly, weekly and final exams.',
  },
  {
    image: asset('/intro/fee-history.webp'),
    title: 'Remind guardians for fee',
    description: 'View and settle each student’s fees.',
  },
];

export function IntroTour({ open, onClose }: { open: boolean; onClose: () => void }) {
  const [step, setStep] = useState(0);
  const [visible, setVisible] = useState(false);

  useEffect(() => {
    if (open) {
      const t = window.setTimeout(() => setVisible(true), 30);
      return () => window.clearTimeout(t);
    }
    setVisible(false);
    setStep(0);
  }, [open]);

  if (!open) return null;

  const isLast = step === STEPS.length - 1;
  const current = STEPS[step];

  const advance = () => {
    if (isLast) {
      onClose();
    } else {
      setStep((s) => s + 1);
    }
  };

  const markerTop = STEPS.length > 1 ? (step / (STEPS.length - 1)) * 100 : 0;

  return createPortal(
    <div
      className={clsx(
        'fixed inset-0 z-[70] flex items-center justify-center p-4',
        visible ? 'intro-overlay-in' : 'opacity-0',
      )}
      style={{
        background:
          'radial-gradient(95% 62% at 50% -6%, #d2f6e7 0%, #e9faf2 46%, #f5fcf9 100%), linear-gradient(180deg, #f1fbf6, #f7fcfa)',
      }}
      role="dialog"
      aria-modal="true"
      aria-label="Let's know the app features"
    >
      <div
        className={clsx(
          'relative w-full max-w-[520px] overflow-hidden rounded-3xl border border-line bg-surface shadow-[0_24px_60px_-20px_rgba(9,61,45,0.25)]',
          visible ? 'intro-card-in' : 'opacity-0',
        )}
      >
        <div className="intro-from-top px-6 pt-6 pb-2 text-center">
          <h2 className="font-display text-[22px] font-bold tracking-[-0.02em] text-ink">
            Let’s know the app features
          </h2>
        </div>

        <div className="flex flex-col gap-4 px-6 py-3 sm:flex-row sm:items-stretch">
          <div className="intro-image-wrap relative mx-auto w-full shrink-0 overflow-hidden rounded-2xl border border-line bg-canvas sm:mx-0 sm:w-[58%]">
            <img
              key={current.image}
              src={current.image}
              alt={current.title}
              className="intro-image-in h-full min-h-[220px] w-full object-contain sm:min-h-[240px]"
              draggable={false}
            />
          </div>

          <div className="flex flex-1 items-stretch gap-3">
            <div className="relative h-full w-6 shrink-0">
              <span className="absolute left-1/2 top-0 bottom-0 w-[2px] -translate-x-1/2 rounded-full bg-line" aria-hidden />
              {STEPS.map((_, index) => (
                <span
                  key={index}
                  className={clsx(
                    'absolute left-1/2 size-1.5 -translate-x-1/2 -translate-y-1/2 rounded-full transition-colors duration-300',
                    index === step ? 'bg-brand' : 'bg-line-strong',
                  )}
                  style={{ top: `${STEPS.length > 1 ? (index / (STEPS.length - 1)) * 100 : 0}%` }}
                  aria-hidden
                />
              ))}
              <span
                className="absolute left-1/2 size-4 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-brand bg-surface shadow-[0_0_0_4px_rgba(140,233,168,0.25)] transition-[top] duration-500 ease-[cubic-bezier(0.22,1,0.36,1)]"
                style={{ top: `${markerTop}%` }}
                aria-hidden
              />
            </div>

            <div key={step} className="intro-step-in flex flex-1 flex-col justify-center gap-1">
              <p className="text-[11px] font-bold uppercase tracking-[0.12em] text-brand/70">
                Step {step + 1} of {STEPS.length}
              </p>
              <h3 className="font-display text-[17px] font-bold leading-tight text-ink">
                {current.title}
              </h3>
              <p className="text-[13px] leading-relaxed text-muted">
                {current.description}
              </p>
            </div>
          </div>
        </div>

        <div className="intro-from-bottom px-6 pb-6 pt-2">
          <button
            type="button"
            onClick={advance}
            className="tap flex h-11 w-full items-center justify-center gap-2 rounded-full bg-brand px-5 text-[14px] font-semibold text-[#04231b] shadow-[0_12px_24px_-16px_rgba(16,191,160,0.9)] transition-transform duration-200 hover:bg-brand-dark active:scale-[0.98]"
          >
            {isLast ? 'Got it' : 'Next'}
            <ChevronRight className="size-4" aria-hidden />
          </button>
        </div>
      </div>
    </div>,
    document.body,
  );
}
