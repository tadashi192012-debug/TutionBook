import { useEffect, useState } from 'react';
import { Copy } from 'lucide-react';
import clsx from 'clsx';
import { Button } from '../ui/Button';
import { Segmented } from '../ui/Segmented';
import { useApp } from '../../state/AppContext';
import { buildReminder } from '../../lib/reminders';
import { updateStudent } from '../../lib/repo';
import { ReminderChannels } from './ReminderChannels';
import { formatMoney } from '../../lib/money';
import type { Student } from '../../lib/types';

const FALLBACK_SETTINGS = {
  id: 'app' as const,
  tutorName: '',
  instituteName: '',
  phone: '',
  overdueAfterDay: 10,
  defaultFee: 0,
  paymentInstructions: '',
  reminderLanguage: 'en' as const,
  lastMonth: '',
  updatedAt: 0,
};

/**
 * Send reminder box: the editable message plus WhatsApp / Messages shortcuts.
 * Without a phone number it shows a small box to save one first. When the
 * student is all clear it greys out and does not work.
 */
export function ReminderPanel({
  student,
  className,
  month,
  outstanding,
  language: controlledLanguage,
  onLanguageChange,
  message: controlledMessage,
  onMessageChange,
}: {
  student: Student;
  className?: string;
  month: string;
  outstanding: number;
  language?: 'en' | 'bn';
  onLanguageChange?: (value: 'en' | 'bn') => void;
  message?: string;
  onMessageChange?: (value: string) => void;
}) {
  const { settings, toast } = useApp();
  const [internalLanguage, setInternalLanguage] = useState<'en' | 'bn'>(
    settings?.reminderLanguage ?? 'en',
  );
  const language = controlledLanguage ?? internalLanguage;
  const setLanguage = (value: 'en' | 'bn') => {
    if (onLanguageChange) onLanguageChange(value);
    else setInternalLanguage(value);
  };

  const [internalMessage, setInternalMessage] = useState('');
  const message = controlledMessage ?? internalMessage;
  const setMessage = (value: string) => {
    if (onMessageChange) onMessageChange(value);
    else setInternalMessage(value);
  };

  const allClear = Math.round(outstanding * 100) / 100 <= 0;
  const [phoneInput, setPhoneInput] = useState('');
  const [savingPhone, setSavingPhone] = useState(false);
  const phoneMissing = !allClear && !student.guardianPhone.trim();

  useEffect(() => {
    setPhoneInput('');
  }, [student.id]);

  const savePhone = async () => {
    const value = phoneInput.trim();
    if (value.replace(/\D/g, '').length < 6) {
      toast('Enter a valid phone number.', 'error');
      return;
    }
    setSavingPhone(true);
    try {
      await updateStudent(student.id, { guardianPhone: value });
      toast('Phone number saved.');
      setPhoneInput('');
    } catch (error) {
      toast(error instanceof Error ? error.message : 'Could not save the phone number.', 'error');
    } finally {
      setSavingPhone(false);
    }
  };

  useEffect(() => {
    // A controlled parent builds the message itself.
    if (controlledMessage !== undefined) return;
    setInternalMessage(
      buildReminder({
        student,
        guardianName: student.guardianName,
        className: className ?? '',
        month,
        outstanding,
        settings: settings ?? FALLBACK_SETTINGS,
        language,
      }),
    );
  }, [student, className, month, outstanding, settings, language, controlledMessage]);

  const copy = async () => {
    if (allClear) return;
    try {
      await navigator.clipboard.writeText(message);
      toast('Reminder copied to clipboard.');
    } catch {
      toast('The browser blocked clipboard access.', 'error');
    }
  };

  return (
    <div
      className={clsx(
        'rounded-xl border p-3 transition-colors',
        allClear ? 'border-line bg-neutral-50/70' : 'border-line bg-surface',
      )}
    >
      <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
        <div>
          <p
            className={clsx(
              'text-[13px] font-semibold',
              allClear ? 'text-muted' : 'text-ink',
            )}
          >
            Send reminder
          </p>
          <p className={clsx('text-[11px]', allClear ? 'text-muted' : 'text-muted')}>
            Outstanding:{' '}
            <span
              className={clsx(
                'num font-medium',
                allClear ? 'text-muted' : 'text-ink-soft',
              )}
            >
              {formatMoney(Math.max(outstanding, 0))}
            </span>
          </p>
        </div>
        <div
          className={clsx(
            'flex items-center gap-1.5',
            allClear && 'pointer-events-none opacity-40 grayscale',
          )}
        >
          <Segmented
            size="sm"
            ariaLabel="Reminder language"
            value={language}
            onChange={setLanguage}
            options={[
              { value: 'en', label: 'EN' },
              { value: 'bn', label: 'বাংলা' },
            ]}
          />
          <Button
            size="icon-sm"
            variant="ghost"
            onClick={copy}
            disabled={allClear}
            aria-label="Copy reminder text"
          >
            <Copy className="size-3.5" aria-hidden />
          </Button>
        </div>
      </div>

      {allClear ? (
        <div className="flex h-[118px] items-center justify-center rounded-lg border border-line bg-neutral-50 text-center text-[12.5px] font-medium text-muted">
          All clear
        </div>
      ) : (
        <>
          <label className="sr-only" htmlFor={`reminder-${student.id}`}>
            Reminder message
          </label>
          <textarea
            id={`reminder-${student.id}`}
            value={message}
            rows={5}
            onChange={(event) => setMessage(event.target.value)}
            className="w-full resize-none rounded-lg border border-line bg-neutral-50/60 px-2.5 py-2 text-[12.5px] leading-relaxed text-ink-soft focus:border-brand focus:bg-surface focus:outline-none focus:ring-2 focus:ring-brand/15"
          />
        </>
      )}

      {phoneMissing ? (
        <div className="mt-2 rounded-xl border border-line bg-neutral-50/70 p-3">
          <p className="text-[12.5px] font-semibold text-ink">
            Add a phone number for this reminder
          </p>
          <p className="mt-0.5 text-[11px] leading-snug text-muted">
            Save the guardian number here. The reminder opens in WhatsApp or Messages with it,
            and the number is saved in the student details.
          </p>
          <div className="mt-2 flex items-center gap-1.5">
            <input
              type="tel"
              inputMode="tel"
              value={phoneInput}
              onChange={(event) => setPhoneInput(event.target.value)}
              onKeyDown={(event) => {
                if (event.key === 'Enter') void savePhone();
              }}
              placeholder="Phone number"
              aria-label="Guardian phone number"
              className="h-10 min-w-0 flex-1 rounded-lg border border-line bg-white px-2.5 text-[13px] text-ink placeholder:text-muted focus:border-brand focus:outline-none focus:ring-2 focus:ring-brand/15"
            />
            <Button
              variant="primary"
              className="h-10 px-4"
              onClick={() => void savePhone()}
              disabled={savingPhone || !phoneInput.trim()}
            >
              {savingPhone ? 'Saving…' : 'Save'}
            </Button>
          </div>
        </div>
      ) : (
        <ReminderChannels
          className="mt-2"
          phone={student.guardianPhone}
          message={message}
          disabled={allClear}
        />
      )}

      {allClear ? (
        <p className="mt-2 text-[11px] leading-snug text-muted">
          This student has no unpaid fee. Reminders are off until a fee is due.
        </p>
      ) : !phoneMissing ? (
        <p className="mt-2 text-[10.5px] leading-snug text-muted">
          These buttons open WhatsApp or Messages with the text filled in. You still press send
          yourself — a website cannot send messages from your SIM automatically.
        </p>
      ) : null}
    </div>
  );
}
