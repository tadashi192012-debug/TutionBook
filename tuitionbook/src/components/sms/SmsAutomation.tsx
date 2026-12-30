import { useEffect, useMemo, useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { onAuthStateChanged } from 'firebase/auth';
import clsx from 'clsx';
import {
  AlertTriangle,
  BellRing,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Clock,
  History,
  Loader2,
  MessageSquareText,
  PenLine,
  RefreshCw,
  Send,
  Smartphone,
  UserCheck,
  Wallet,
  Wifi,
  WifiOff,
  XCircle,
} from 'lucide-react';
import { Button } from '../ui/Button';
import { Modal } from '../ui/Modal';
import { Input, Textarea } from '../ui/Field';
import { Badge } from '../ui/Badge';
import { useApp } from '../../state/AppContext';
import { db } from '../../lib/db';
import { auth } from '../../lib/firebase';
import { buildStudentRows } from '../../lib/selectors';
import { formatDate, formatDateTime, monthLabel, todayISO } from '../../lib/date';
import {
  DEFAULT_DAILY_LIMIT,
  MAX_DAILY_LIMIT,
  SETUP_STATE_HELP,
  SETUP_STATE_TITLE,
  SMS_CATEGORY_LABEL,
  SMS_STATUS_LABEL,
  assessSetup,
  buildAttendanceAlertSms,
  buildFeeReminderSms,
  buildPaymentConfirmationSms,
  createDevicePairing,
  createSmsJobs,
  explainCallableError,
  maskPhone,
  normalizeSmsPhone,
  retrySmsJob,
  saveDailyLimit,
  smsPartCount,
  watchDailyLimit,
  watchSmsLogs,
  watchTeacherDevices,
  type CreateSmsJobsResult,
  type DeviceInfo,
  type OutgoingSms,
  type PairingResult,
  type SmsCategory,
  type SmsJobRecord,
  type SmsSetupState,
  type SmsStatus,
} from '../../lib/sms';
import type { AppSettings } from '../../lib/types';

const FALLBACK_SETTINGS: AppSettings = {
  id: 'app',
  tutorName: '',
  instituteName: '',
  phone: '',
  overdueAfterDay: 10,
  defaultFee: 0,
  paymentInstructions: '',
  reminderLanguage: 'en',
  lastMonth: '',
  updatedAt: 0,
};

type Tab = 'fee' | 'attendance' | 'payment' | 'custom';

interface Draft {
  key: string;
  phone: string;
  rawPhone: string;
  studentName: string;
  message: string;
  category: SmsCategory;
  studentId: string | null;
}

const APK_URL = (import.meta.env.VITE_SMS_APK_URL as string | undefined)?.trim() ?? '';

const stateTone: Record<SmsSetupState, 'green' | 'amber' | 'red' | 'blue' | 'neutral'> = {
  not_installed: 'neutral',
  installation_required: 'blue',
  permission_required: 'amber',
  sim_selection_required: 'amber',
  connecting: 'blue',
  connected: 'green',
  disconnected: 'amber',
  permission_denied: 'red',
  unsupported: 'red',
};

const logTone: Record<SmsStatus, 'green' | 'amber' | 'red' | 'blue' | 'neutral'> = {
  pending: 'neutral',
  processing: 'blue',
  sent: 'blue',
  delivered: 'green',
  failed: 'red',
};

function parseDraftPhone(raw: string): string {
  return normalizeSmsPhone(raw) ?? '';
}

export function SmsAutomation() {
  const { settings, month, toast } = useApp();
  const activeSettings = settings ?? FALLBACK_SETTINGS;

  const [uid, setUid] = useState<string | null>(auth?.currentUser?.uid ?? null);
  const [open, setOpen] = useState(false);
  const [devices, setDevices] = useState<DeviceInfo[]>([]);
  const [logs, setLogs] = useState<SmsJobRecord[]>([]);
  const [dailyLimit, setDailyLimit] = useState(DEFAULT_DAILY_LIMIT);
  const [limitDraft, setLimitDraft] = useState('');
  const [savingLimit, setSavingLimit] = useState(false);
  const [rtdbError, setRtdbError] = useState<string | null>(null);

  const [pairing, setPairing] = useState<PairingResult | null>(null);
  const [pairingBusy, setPairingBusy] = useState(false);

  const [tab, setTab] = useState<Tab>('fee');
  const [language, setLanguage] = useState<'en' | 'bn'>(activeSettings.reminderLanguage);
  const [selected, setSelected] = useState<Record<string, boolean>>({});
  const [customPhone, setCustomPhone] = useState('');
  const [customMessage, setCustomMessage] = useState('');
  const [confirmList, setConfirmList] = useState<Draft[] | null>(null);
  const [sending, setSending] = useState(false);
  const [result, setResult] = useState<CreateSmsJobsResult | null>(null);
  const [feedback, setFeedback] = useState<string | null>(null);
  const [retrying, setRetrying] = useState<string | null>(null);
  const [historyOpen, setHistoryOpen] = useState(false);
  const [historyFilter, setHistoryFilter] = useState<'all' | 'sent' | 'failed'>('all');
  const [expanded, setExpanded] = useState<string | null>(null);

  useEffect(() => {
    if (!auth) return;
    return onAuthStateChanged(auth, (user) => setUid(user?.uid ?? null));
  }, []);

  useEffect(() => {
    setLanguage(activeSettings.reminderLanguage);
  }, [activeSettings.reminderLanguage]);

  // Live Realtime Database listeners for the signed-in teacher only.
  useEffect(() => {
    if (!uid) {
      setDevices([]);
      setLogs([]);
      return;
    }
    setRtdbError(null);
    const stopDevices = watchTeacherDevices(uid, setDevices, (message) => setRtdbError(message));
    const stopLogs = watchSmsLogs(uid, setLogs, () => undefined);
    const stopLimit = watchDailyLimit(uid, (limit) => {
      setDailyLimit(limit);
      setLimitDraft(String(limit));
    });
    return () => {
      stopDevices();
      stopLogs();
      stopLimit();
    };
  }, [uid]);

  const data = useLiveQuery(async () => {
    const [students, classes, batches, invoices, payments] = await Promise.all([
      db.students.toArray(),
      db.classes.toArray(),
      db.batches.toArray(),
      db.invoices.toArray(),
      db.payments.toArray(),
    ]);
    return { students, classes, batches, invoices, payments };
  }, []);

  const rows = useMemo(() => {
    if (!data) return [];
    return buildStudentRows({
      ...data,
      month,
      overdueAfterDay: activeSettings.overdueAfterDay,
    });
  }, [data, month, activeSettings.overdueAfterDay]);

  const assessment = useMemo(
    () => assessSetup(devices, Boolean(pairing)),
    [devices, pairing],
  );
  const device = assessment.device;
  const setupState = assessment.state;

  const usedToday = useMemo(() => {
    if (!device) return 0;
    return device.dailyDate === todayISO() ? Number(device.dailySent ?? 0) : 0;
  }, [device]);
  const remainingToday = Math.max(0, dailyLimit - usedToday);

  /* --------------------------- draft messages --------------------------- */

  const feeDrafts = useMemo<Draft[]>(() => {
    return rows
      .filter((row) => row.student.status === 'active' && row.balance > 0.5)
      .map((row) => {
        const rawPhone = row.student.guardianPhone.trim();
        const phone = parseDraftPhone(rawPhone);
        const message = phone
          ? buildFeeReminderSms({
              student: row.student,
              className: row.className,
              month,
              outstanding: row.balance,
              settings: activeSettings,
              language,
            })
          : '';
        return {
          key: `fee:${row.student.id}`,
          phone,
          rawPhone,
          studentName: row.student.name,
          message,
          category: 'fee_reminder' as const,
          studentId: row.student.id,
        };
      })
      .sort((a, b) => a.studentName.localeCompare(b.studentName));
  }, [rows, month, activeSettings, language]);

  const attendanceDrafts = useMemo<Draft[]>(() => {
    return rows
      .filter((row) => row.student.status === 'active')
      .map((row) => {
        const rawPhone = row.student.guardianPhone.trim();
        const phone = parseDraftPhone(rawPhone);
        const message = phone
          ? buildAttendanceAlertSms({
              student: row.student,
              className: row.className,
              settings: activeSettings,
              language,
            })
          : '';
        return {
          key: `att:${row.student.id}`,
          phone,
          rawPhone,
          studentName: row.student.name,
          message,
          category: 'attendance_alert' as const,
          studentId: row.student.id,
        };
      })
      .sort((a, b) => a.studentName.localeCompare(b.studentName));
  }, [rows, activeSettings, language]);

  const paymentDrafts = useMemo<Draft[]>(() => {
    if (!data) return [];
    const studentById = new Map(data.students.map((student) => [student.id, student]));
    const classById = new Map(rows.map((row) => [row.student.id, row.className]));
    return data.payments
      .filter((payment) => payment.month === month)
      .map<Draft | null>((payment) => {
        const student = studentById.get(payment.studentId);
        if (!student) return null;
        const rawPhone = student.guardianPhone.trim();
        const phone = parseDraftPhone(rawPhone);
        const message = phone
          ? buildPaymentConfirmationSms({
              student,
              className: classById.get(student.id) ?? '—',
              payment,
              settings: activeSettings,
              language,
            })
          : '';
        return {
          key: `pay:${payment.id}`,
          phone,
          rawPhone,
          studentName: student.name,
          message,
          category: 'payment_confirmation' as const,
          studentId: student.id,
        };
      })
      .filter((draft): draft is Draft => draft !== null)
      .sort((a, b) => a.studentName.localeCompare(b.studentName));
  }, [data, rows, month, activeSettings, language]);

  const customDraft = useMemo<Draft>(() => {
    const phone = parseDraftPhone(customPhone);
    return {
      key: 'custom',
      phone,
      rawPhone: customPhone.trim(),
      studentName: '',
      message: customMessage.trim(),
      category: 'custom',
      studentId: null,
    };
  }, [customPhone, customMessage]);

  const currentDrafts = useMemo<Draft[]>(() => {
    if (tab === 'fee') return feeDrafts;
    if (tab === 'attendance') return attendanceDrafts;
    if (tab === 'payment') return paymentDrafts;
    return [customDraft];
  }, [tab, feeDrafts, attendanceDrafts, paymentDrafts, customDraft]);

  const selectableDrafts = useMemo(
    () => currentDrafts.filter((draft) => draft.phone && draft.message),
    [currentDrafts],
  );
  const selectedDrafts = useMemo(
    () => selectableDrafts.filter((draft) => selected[draft.key]),
    [selectableDrafts, selected],
  );

  const switchTab = (next: Tab) => {
    setTab(next);
    setSelected({});
    setResult(null);
    setFeedback(null);
  };

  const toggleDraft = (key: string) => {
    setSelected((current) => ({ ...current, [key]: !current[key] }));
  };

  const selectAll = () => {
    const next: Record<string, boolean> = {};
    for (const draft of selectableDrafts) next[draft.key] = true;
    setSelected(next);
  };

  const startConfirm = (drafts: Draft[]) => {
    if (!drafts.length) return;
    if (setupState !== 'connected' || !device) {
      setFeedback('Connect the SMS device first. The setup section shows what is missing.');
      return;
    }
    setConfirmList(drafts);
  };

  const confirmSend = async () => {
    if (!confirmList || !device || sending) return;
    const outgoing: OutgoingSms[] = confirmList.map((draft) => ({
      phone: draft.phone,
      message: draft.message,
      category: draft.category,
      studentId: draft.studentId,
      studentName: draft.studentName || null,
    }));
    setSending(true);
    setFeedback(null);
    try {
      const created = await createSmsJobs(device.deviceId, outgoing);
      setResult(created);
      setConfirmList(null);
      setSelected({});
      if (tab === 'custom') {
        setCustomMessage('');
      }
      setFeedback(
        created.rejected.length
          ? `${created.created.length} message(s) queued. ${created.rejected.length} rejected — see details below.`
          : `${created.created.length} message(s) queued. They stay pending while the phone is offline and resume when it reconnects.`,
      );
    } catch (error) {
      const message = explainCallableError(error);
      setFeedback(message);
      toast(message, 'error');
    } finally {
      setSending(false);
    }
  };

  const connectDevice = async () => {
    if (pairingBusy) return;
    if (!uid) {
      setFeedback('Sign in to TuitionBook first. SMS jobs need your teacher account.');
      return;
    }
    setPairingBusy(true);
    setFeedback(null);
    try {
      const created = await createDevicePairing();
      setPairing(created);
    } catch (error) {
      const message = explainCallableError(error);
      setFeedback(message);
      toast(message, 'error');
    } finally {
      setPairingBusy(false);
    }
  };

  const saveLimit = async () => {
    if (!uid) return;
    const parsed = Number(limitDraft);
    if (!Number.isFinite(parsed) || parsed < 1 || parsed > MAX_DAILY_LIMIT) {
      setFeedback(`Daily limit must be between 1 and ${MAX_DAILY_LIMIT}.`);
      return;
    }
    setSavingLimit(true);
    try {
      await saveDailyLimit(uid, parsed);
      setFeedback(`Daily limit saved: ${Math.round(parsed)} messages per day.`);
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Could not save the daily limit.';
      setFeedback(message);
      toast(message, 'error');
    } finally {
      setSavingLimit(false);
    }
  };

  const retryJob = async (log: SmsJobRecord) => {
    if (!log.jobId || retrying) return;
    setRetrying(log.jobId);
    setFeedback(null);
    try {
      await retrySmsJob(log.jobId);
      setFeedback('The failed message was queued again. The phone will try it when it is online.');
    } catch (error) {
      const message = explainCallableError(error);
      setFeedback(message);
      toast(message, 'error');
    } finally {
      setRetrying(null);
    }
  };

  const retryAllFailed = async () => {
    const failed = logs.filter((log) => log.status === 'failed' && log.jobId);
    for (const log of failed.slice(0, 20)) {
      try {
        await retrySmsJob(log.jobId as string);
      } catch {
        // The per-row Retry button reports individual failures.
      }
    }
    setFeedback(`Queued ${Math.min(failed.length, 20)} failed message(s) again.`);
  };

  /* ----------------------------- progress ----------------------------- */

  const progress = useMemo(() => {
    const counts: Record<SmsStatus, number> = {
      pending: 0,
      processing: 0,
      sent: 0,
      delivered: 0,
      failed: 0,
    };
    for (const log of logs) {
      const status = (log.status ?? 'pending') as SmsStatus;
      if (status in counts) counts[status] += 1;
    }
    const total = Object.values(counts).reduce((sum, value) => sum + value, 0);
    const finished = counts.sent + counts.delivered + counts.failed;
    return {
      counts,
      total,
      finished,
      percent: total ? Math.round((finished / total) * 100) : 0,
    };
  }, [logs]);

  const filteredHistory = useMemo(() => {
    if (historyFilter === 'sent') {
      return logs.filter((log) => log.status === 'sent' || log.status === 'delivered');
    }
    if (historyFilter === 'failed') return logs.filter((log) => log.status === 'failed');
    return logs;
  }, [logs, historyFilter]);

  const confirmCount = confirmList?.length ?? 0;
  const confirmParts = useMemo(
    () => (confirmList ?? []).reduce((sum, draft) => sum + smsPartCount(draft.message), 0),
    [confirmList],
  );

  const filteredCandidates = useMemo(() => {
    if (tab === 'custom') return [];
    return currentDrafts;
  }, [tab, currentDrafts]);

  const invalidCandidates = filteredCandidates.filter((draft) => !draft.phone);
  const draftsForTab = filteredCandidates.filter((draft) => draft.phone);

  const statusLine = useMemo(() => {
    if (!uid) return 'Sign in to use SMS automation.';
    return SETUP_STATE_HELP[setupState];
  }, [uid, setupState]);

  return (
    <section
      aria-label="SMS Automation"
      className="glass-tint rounded-2xl border border-line card-shadow"
    >
      <button
        type="button"
        onClick={() => setOpen((value) => !value)}
        aria-expanded={open}
        className="tap flex w-full items-center justify-between gap-2 rounded-2xl px-3 py-3 text-left"
      >
        <span className="flex min-w-0 items-center gap-2">
          <span className="grid size-9 shrink-0 place-items-center rounded-xl bg-brand-soft text-brand">
            <MessageSquareText className="size-4.5" aria-hidden />
          </span>
          <span className="min-w-0">
            <span className="block truncate font-display text-[15px] font-semibold text-ink">
              SMS Automation
            </span>
            <span className="mt-0.5 flex items-center gap-1.5 text-[11px] text-muted">
              {setupState === 'connected' ? (
                <Wifi className="size-3 text-success" aria-hidden />
              ) : (
                <WifiOff className="size-3 text-muted" aria-hidden />
              )}
              <span className="truncate">
                {SETUP_STATE_TITLE[setupState]}
                {device && setupState === 'connected' && assessment.selectedSim
                  ? ` · ${simLabel(assessment.selectedSim)}`
                  : ''}
              </span>
            </span>
          </span>
        </span>
        <span className="flex shrink-0 items-center gap-1.5">
          <Badge tone={stateTone[setupState]} dot>
            {setupState === 'connected' ? 'Ready' : SETUP_STATE_TITLE[setupState]}
          </Badge>
          {open ? (
            <ChevronUp className="size-4 text-muted" aria-hidden />
          ) : (
            <ChevronDown className="size-4 text-muted" aria-hidden />
          )}
        </span>
      </button>

      {open ? (
        <div className="space-y-3 border-t border-line px-3 pb-3 pt-3">
          {!uid ? (
            <Notice tone="amber">
              Sign in with your TuitionBook account to set up SMS. The companion phone sends
              messages through your own SIM; the mobile operator's SMS package and charges apply.
            </Notice>
          ) : null}

          {rtdbError ? <Notice tone="red">{rtdbError}</Notice> : null}

          {/* -------------------------- Setup -------------------------- */}
          <div className="rounded-xl border border-line bg-surface/70 p-3">
            <div className="flex flex-wrap items-start justify-between gap-2">
              <div className="min-w-0">
                <p className="text-[11px] font-bold uppercase tracking-[0.12em] text-brand">
                  SMS Setup
                </p>
                <p className="mt-1 text-[13.5px] font-semibold text-ink">
                  {SETUP_STATE_TITLE[setupState]}
                </p>
              </div>
              <Badge tone={stateTone[setupState]} dot>
                {SETUP_STATE_TITLE[setupState]}
              </Badge>
            </div>
            <p className="mt-1.5 text-[12px] leading-relaxed text-muted">{statusLine}</p>

            {setupState === 'connected' && device ? (
              <div className="mt-2.5 grid grid-cols-2 gap-2 text-[11.5px]">
                <Info label="Device" value={device.name || 'Android phone'} />
                <Info
                  label="Selected SIM"
                  value={
                    assessment.selectedSim ? simLabel(assessment.selectedSim) : 'Default SIM'
                  }
                />
                <Info
                  label="Last sync"
                  value={device.lastSync ? formatDateTime(device.lastSync) : '—'}
                />
                <Info
                  label="Sent today"
                  value={`${usedToday} of ${dailyLimit}`}
                />
                <Info
                  label="Battery"
                  value={
                    device.batteryOptimizationIgnored
                      ? 'Optimisation off'
                      : 'Optimisation may delay sending'
                  }
                />
                <Info label="Daily limit" value={`${dailyLimit} / day`} />
              </div>
            ) : null}

            {device && setupState !== 'connected' && setupState !== 'unsupported' ? (
              <div className="mt-2.5 grid grid-cols-2 gap-2 text-[11.5px]">
                <Info label="Device" value={device.name || 'Android phone'} />
                <Info
                  label="Last seen"
                  value={device.lastSeen ? formatDateTime(device.lastSeen) : '—'}
                />
              </div>
            ) : null}

            {uid ? (
              <div className="mt-3 flex flex-wrap items-center gap-2">
                {setupState !== 'connected' ? (
                  <Button
                    size="sm"
                    variant="primary"
                    onClick={() => void connectDevice()}
                    disabled={pairingBusy || setupState === 'unsupported'}
                  >
                    {pairingBusy ? (
                      <Loader2 className="size-3.5 animate-spin" aria-hidden />
                    ) : (
                      <Smartphone className="size-3.5" aria-hidden />
                    )}
                    {device ? 'Pair again' : 'Connect SMS Device'}
                  </Button>
                ) : (
                  <Badge tone="green" dot>
                    Device paired — keep it online
                  </Badge>
                )}
                {device && setupState === 'permission_required' && device.permissions ? (
                  <span className="text-[11px] text-muted">
                    SMS: {device.permissions.sendSms ?? 'not requested'} · Phone: {' '}
                    {device.permissions.readPhoneState ?? 'not requested'}
                  </span>
                ) : null}
              </div>
            ) : null}

            {pairing && setupState !== 'connected' ? (
              <div className="mt-3 rounded-xl border border-brand/30 bg-brand-soft/60 p-3">
                <p className="text-[11.5px] font-semibold text-ink">
                  One-time pairing code — valid for 10 minutes
                </p>
                <p className="num mt-1.5 select-all text-center font-display text-[28px] font-bold tracking-[0.22em] text-ink">
                  {pairing.code}
                </p>
                <ol className="mt-2 list-decimal space-y-1 pl-4 text-[11.5px] leading-relaxed text-ink-soft">
                  <li>
                    Install the TuitionBook SMS Companion APK on the Android phone that has the SIM.
                  </li>
                  <li>Open the companion app and enter this pairing code.</li>
                  <li>Grant the SMS and phone-state permissions it asks for.</li>
                  <li>Select the SIM to send from.</li>
                  <li>Return here — the status changes to Connected automatically.</li>
                </ol>
                {APK_URL ? (
                  <a
                    href={APK_URL}
                    target="_blank"
                    rel="noreferrer noopener"
                    className="tap mt-2 inline-flex h-9 items-center gap-1.5 rounded-full border border-brand/40 bg-surface px-3.5 text-[12.5px] font-semibold text-ink hover:border-brand/60"
                  >
                    Download companion APK
                  </a>
                ) : (
                  <p className="mt-2 text-[11px] leading-relaxed text-muted">
                    No APK download link is configured for this build. Build the APK from the
                    <span className="font-mono"> android-companion </span> folder and set{' '}
                    <span className="font-mono">VITE_SMS_APK_URL</span> to its download link, or
                    install it directly on the phone.
                  </p>
                )}
                <p className="mt-2 text-[10.5px] leading-relaxed text-muted">
                  A website cannot install an APK or grant Android permissions by itself. The
                  teacher must open the installer and approve each permission on the phone.
                </p>
              </div>
            ) : null}

            {setupState === 'unsupported' ? (
              <p className="mt-2 rounded-lg border border-danger/30 bg-danger-soft px-2.5 py-2 text-[11.5px] leading-relaxed text-danger">
                This phone reports no usable telephony or SIM. Use an Android phone with an active
                SIM card.
              </p>
            ) : null}

            {uid ? (
              <div className="mt-3 flex flex-wrap items-end gap-2 border-t border-line pt-3">
                <label className="min-w-[150px] flex-1">
                  <span className="text-[11px] font-semibold text-ink-soft">
                    Daily sending limit (messages per day)
                  </span>
                  <Input
                    type="number"
                    min={1}
                    max={MAX_DAILY_LIMIT}
                    inputMode="numeric"
                    value={limitDraft || String(dailyLimit)}
                    onChange={(event) => setLimitDraft(event.target.value)}
                    className="mt-1 !h-9"
                  />
                </label>
                <Button
                  size="sm"
                  onClick={() => void saveLimit()}
                  disabled={savingLimit}
                >
                  {savingLimit ? 'Saving…' : 'Save limit'}
                </Button>
                <p className="w-full text-[10.5px] leading-relaxed text-muted">
                  Remaining today: {remainingToday}. The mobile operator's SMS packages, charges
                  and sending limits still apply. SMS is not free or unlimited.
                </p>
              </div>
            ) : null}
          </div>

          {/* -------------------------- Actions -------------------------- */}
          <div className="rounded-xl border border-line bg-surface/70 p-3">
            <div className="flex flex-wrap gap-1.5">
              <TabButton
                active={tab === 'fee'}
                onClick={() => switchTab('fee')}
                icon={<BellRing className="size-3.5" aria-hidden />}
                label="Fee reminders"
              />
              <TabButton
                active={tab === 'attendance'}
                onClick={() => switchTab('attendance')}
                icon={<UserCheck className="size-3.5" aria-hidden />}
                label="Attendance alerts"
              />
              <TabButton
                active={tab === 'payment'}
                onClick={() => switchTab('payment')}
                icon={<Wallet className="size-3.5" aria-hidden />}
                label="Payment confirmations"
              />
              <TabButton
                active={tab === 'custom'}
                onClick={() => switchTab('custom')}
                icon={<PenLine className="size-3.5" aria-hidden />}
                label="Custom SMS"
              />
            </div>

            <div className="mt-2.5 flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-1.5">
                <span className="text-[11px] font-semibold text-muted">Message language</span>
                <div className="inline-flex overflow-hidden rounded-full border border-line">
                  {(['en', 'bn'] as const).map((code) => (
                    <button
                      key={code}
                      type="button"
                      onClick={() => setLanguage(code)}
                      className={clsx(
                        'tap h-7 px-2.5 text-[11px] font-semibold',
                        language === code
                          ? 'bg-brand text-[#04231b]'
                          : 'bg-surface text-ink-soft hover:text-ink',
                      )}
                    >
                      {code === 'en' ? 'EN' : 'বাংলা'}
                    </button>
                  ))}
                </div>
              </div>
              {tab === 'fee' ? (
                <span className="text-[11px] text-muted">
                  {monthLabel(month)} · {draftsForTab.length} unpaid with a valid number
                </span>
              ) : null}
              {tab === 'payment' ? (
                <span className="text-[11px] text-muted">
                  {monthLabel(month)} · {draftsForTab.length} payment(s)
                </span>
              ) : null}
            </div>

            {tab === 'custom' ? (
              <div className="mt-3 space-y-2.5">
                <label className="block">
                  <span className="text-[11.5px] font-semibold text-ink-soft">
                    Parent phone number
                  </span>
                  <Input
                    className="mt-1"
                    value={customPhone}
                    placeholder="01XXXXXXXXX"
                    inputMode="tel"
                    onChange={(event) => setCustomPhone(event.target.value)}
                  />
                  {customPhone.trim() && !customDraft.phone ? (
                    <span className="mt-1 block text-[11px] text-danger">
                      Enter a valid Bangladesh mobile number (01[3-9]XXXXXXXX).
                    </span>
                  ) : null}
                </label>
                <label className="block">
                  <span className="text-[11.5px] font-semibold text-ink-soft">Message</span>
                  <Textarea
                    className="mt-1"
                    rows={4}
                    value={customMessage}
                    maxLength={1000}
                    placeholder="Write the SMS text…"
                    onChange={(event) => setCustomMessage(event.target.value)}
                  />
                  <span className="mt-1 block text-[11px] text-muted">
                    {customMessage.length} characters ·{' '}
                    {smsPartCount(customMessage.trim())} SMS part(s)
                  </span>
                </label>
                {customDraft.message ? (
                  <PreviewBox draft={customDraft} />
                ) : null}
                <Button
                  variant="primary"
                  size="sm"
                  onClick={() => startConfirm([customDraft])}
                  disabled={!customDraft.phone || !customDraft.message}
                >
                  <Send className="size-3.5" aria-hidden />
                  Send SMS
                </Button>
              </div>
            ) : (
              <>
                <div className="mt-2.5 flex flex-wrap items-center gap-1.5">
                  <Button size="sm" variant="ghost" onClick={selectAll} disabled={!selectableDrafts.length}>
                    Select all
                  </Button>
                  <Button
                    size="sm"
                    variant="ghost"
                    onClick={() => setSelected({})}
                    disabled={!selectedDrafts.length}
                  >
                    Clear
                  </Button>
                  <Button
                    size="sm"
                    variant="primary"
                    onClick={() => startConfirm(selectedDrafts)}
                    disabled={!selectedDrafts.length || setupState !== 'connected'}
                  >
                    <Send className="size-3.5" aria-hidden />
                    {tab === 'fee'
                      ? 'Send fee reminders'
                      : tab === 'attendance'
                        ? 'Send attendance alerts'
                        : 'Send payment confirmations'}{' '}
                    ({selectedDrafts.length})
                  </Button>
                  {tab === 'fee' && selectableDrafts.length > 0 ? (
                    <Button
                      size="sm"
                      onClick={() => startConfirm(selectableDrafts)}
                      disabled={setupState !== 'connected'}
                    >
                      Send all ({selectableDrafts.length})
                    </Button>
                  ) : null}
                </div>

                {draftsForTab.length === 0 ? (
                  <p className="mt-3 rounded-lg border border-dashed border-line px-3 py-4 text-center text-[12px] text-muted">
                    {tab === 'fee'
                      ? `No unpaid students with a valid parent phone number in ${monthLabel(month)}.`
                      : tab === 'payment'
                        ? `No payments recorded in ${monthLabel(month)} yet.`
                        : 'No active students with a valid parent phone number.'}
                  </p>
                ) : (
                  <ul className="mt-2.5 max-h-[320px] space-y-2 overflow-y-auto pr-0.5">
                    {draftsForTab.slice(0, 100).map((draft) => (
                      <li
                        key={draft.key}
                        className={clsx(
                          'rounded-xl border p-2.5',
                          selected[draft.key]
                            ? 'border-brand/50 bg-brand-soft/40'
                            : 'border-line bg-surface',
                        )}
                      >
                        <label className="flex cursor-pointer items-start gap-2">
                          <input
                            type="checkbox"
                            checked={Boolean(selected[draft.key])}
                            onChange={() => toggleDraft(draft.key)}
                            className="mt-1 size-4 accent-[#10bfa0]"
                          />
                          <span className="min-w-0 flex-1">
                            <span className="flex flex-wrap items-baseline justify-between gap-1">
                              <span className="text-[13px] font-semibold text-ink">
                                {draft.studentName || 'Custom recipient'}
                              </span>
                              <span className="num text-[11px] text-muted">
                                {maskPhone(draft.phone)}
                              </span>
                            </span>
                            <span className="mt-1 line-clamp-2 block whitespace-pre-line text-[11.5px] leading-relaxed text-ink-soft">
                              {draft.message}
                            </span>
                            {tab === 'attendance' ? (
                              <span className="mt-1 block text-[10.5px] text-muted">
                                Alert date {formatDate(todayISO())} — tick only the students who
                                were absent.
                              </span>
                            ) : null}
                          </span>
                        </label>
                      </li>
                    ))}
                  </ul>
                )}

                {draftsForTab.length > 100 ? (
                  <p className="mt-1.5 text-[11px] text-muted">
                    Showing the first 100 recipients. Select all to include everyone.
                  </p>
                ) : null}

                {invalidCandidates.length > 0 ? (
                  <div className="mt-2 rounded-lg border border-warn/30 bg-warn-soft px-2.5 py-2 text-[11px] leading-relaxed text-warn">
                    {invalidCandidates.length} student(s) skipped because the parent phone number
                    is missing or not a valid Bangladesh mobile number:{' '}
                    {invalidCandidates
                      .slice(0, 8)
                      .map((draft) => draft.studentName)
                      .join(', ')}
                    {invalidCandidates.length > 8 ? '…' : ''}
                  </div>
                ) : null}
              </>
            )}

            {feedback ? <p className="mt-2.5 text-[11.5px] leading-relaxed text-ink-soft">{feedback}</p> : null}

            {result ? (
              <div className="mt-2.5 space-y-1.5">
                <p className="text-[12px] font-semibold text-ink">
                  {result.created.length} queued · {result.rejected.length} rejected · daily usage{' '}
                  {result.dailyUsed}/{result.dailyLimit}
                </p>
                {result.rejected.length > 0 ? (
                  <ul className="space-y-1">
                    {result.rejected.slice(0, 20).map((item, index) => (
                      <li
                        key={`${item.phone}-${index}`}
                        className="rounded-lg border border-danger/25 bg-danger-soft px-2.5 py-1.5 text-[11px] text-danger"
                      >
                        {item.studentName ? `${item.studentName} · ` : ''}
                        {maskPhone(item.phone)} — {item.reason}
                      </li>
                    ))}
                  </ul>
                ) : null}
              </div>
            ) : null}
          </div>

          {/* -------------------------- Progress -------------------------- */}
          <div className="rounded-xl border border-line bg-surface/70 p-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <p className="text-[11px] font-bold uppercase tracking-[0.12em] text-brand">
                Sending progress
              </p>
              <span className="text-[11px] text-muted">
                {progress.finished}/{progress.total} finished
              </span>
            </div>
            <div className="mt-2 h-2 w-full overflow-hidden rounded-full bg-neutral-100">
              <div
                className="h-full rounded-full bg-brand transition-[width] duration-500"
                style={{ width: `${progress.percent}%` }}
              />
            </div>
            <div className="mt-2.5 grid grid-cols-2 gap-1.5 sm:grid-cols-5">
              <CountChip label="Pending" value={progress.counts.pending} tone="neutral" />
              <CountChip label="Processing" value={progress.counts.processing} tone="blue" />
              <CountChip label="Sent" value={progress.counts.sent} tone="blue" />
              <CountChip label="Delivered" value={progress.counts.delivered} tone="green" />
              <CountChip label="Failed" value={progress.counts.failed} tone="red" />
            </div>
            <p className="mt-2 text-[10.5px] leading-relaxed text-muted">
              Sent means the phone handed the SMS to the mobile network. Delivered appears only
              when the operator returns a delivery report. Delivery reports are not available on
              every network.
            </p>

            {logs.length > 0 ? (
              <div className="mt-2.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <p className="text-[12px] font-semibold text-ink">Recent messages</p>
                  {progress.counts.failed > 0 ? (
                    <Button size="sm" variant="danger-ghost" onClick={() => void retryAllFailed()}>
                      <RefreshCw className="size-3.5" aria-hidden />
                      Retry failed
                    </Button>
                  ) : null}
                </div>
                <ul className="mt-1.5 space-y-1.5">
                  {logs.slice(0, 8).map((log) => (
                    <LogRow
                      key={log.messageId}
                      log={log}
                      retrying={retrying === log.jobId}
                      onRetry={() => void retryJob(log)}
                    />
                  ))}
                </ul>
              </div>
            ) : (
              <p className="mt-2 text-[11.5px] text-muted">
                No SMS jobs yet. Messages you send appear here with their real status.
              </p>
            )}

            <button
              type="button"
              onClick={() => setHistoryOpen((value) => !value)}
              className="tap mt-2.5 inline-flex items-center gap-1.5 text-[12px] font-semibold text-brand hover:underline"
              aria-expanded={historyOpen}
            >
              <History className="size-3.5" aria-hidden />
              {historyOpen ? 'Hide SMS history' : `SMS history (${logs.length})`}
            </button>

            {historyOpen ? (
              <div className="mt-2">
                <div className="flex flex-wrap gap-1.5">
                  {(['all', 'sent', 'failed'] as const).map((value) => (
                    <button
                      key={value}
                      type="button"
                      onClick={() => setHistoryFilter(value)}
                      className={clsx(
                        'tap rounded-full border px-2.5 py-1 text-[11px] font-semibold',
                        historyFilter === value
                          ? 'border-brand/50 bg-brand-soft text-brand-dark'
                          : 'border-line bg-surface text-ink-soft hover:text-ink',
                      )}
                    >
                      {value === 'all' ? 'All' : value === 'sent' ? 'Successful' : 'Failed'}
                    </button>
                  ))}
                </div>
                {filteredHistory.length === 0 ? (
                  <p className="mt-2 text-[11.5px] text-muted">No messages in this view.</p>
                ) : (
                  <ul className="mt-2 max-h-[320px] space-y-1.5 overflow-y-auto pr-0.5">
                    {filteredHistory.map((log) => (
                      <li key={log.messageId} className="rounded-lg border border-line bg-surface">
                        <LogRow
                          log={log}
                          retrying={retrying === log.jobId}
                          onRetry={() => void retryJob(log)}
                          onToggle={() =>
                            setExpanded((current) =>
                              current === log.messageId ? null : (log.messageId ?? null),
                            )
                          }
                          expanded={expanded === log.messageId}
                        />
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            ) : null}
          </div>
        </div>
      ) : null}

      <Modal
        open={Boolean(confirmList)}
        onClose={() => {
          if (!sending) setConfirmList(null);
        }}
        title={
          confirmCount === 1 ? 'Send this SMS?' : `Send ${confirmCount} SMS messages?`
        }
        description={
          device
            ? `Sender: ${device.name || 'Android phone'}${
                assessment.selectedSim ? ` · SIM: ${simLabel(assessment.selectedSim)}` : ''
              } · ${confirmParts} SMS part(s) · ${remainingToday} left in today's limit`
            : undefined
        }
        size="lg"
        footer={
          <>
            <Button onClick={() => setConfirmList(null)} disabled={sending}>
              Cancel
            </Button>
            <Button
              variant="primary"
              onClick={() => void confirmSend()}
              disabled={sending || confirmCount === 0 || setupState !== 'connected'}
            >
              {sending ? (
                <Loader2 className="size-3.5 animate-spin" aria-hidden />
              ) : (
                <Send className="size-3.5" aria-hidden />
              )}
              {sending ? 'Queueing…' : `Send ${confirmCount} SMS`}
            </Button>
          </>
        }
      >
        {confirmList ? (
          <div className="space-y-2.5">
            <div
              className={clsx(
                'rounded-xl border px-3 py-2.5 text-[11.5px] leading-relaxed',
                confirmCount >= 10 || confirmParts >= 20
                  ? 'border-warn/40 bg-warn-soft text-warn'
                  : 'border-line bg-neutral-50 text-muted',
              )}
            >
              <p className="flex items-start gap-1.5">
                <AlertTriangle className="mt-0.5 size-3.5 shrink-0" aria-hidden />
                <span>
                  {confirmCount >= 10 || confirmParts >= 20 ? (
                    <strong>Large batch: </strong>
                  ) : null}
                  These messages are sent from your own SIM through the mobile operator. Each SMS
                  part may cost money, and your operator's SMS package and daily sending limits
                  still apply. SMS is not free or unlimited. Identical messages to the same number
                  within 24 hours are blocked as duplicates.
                </span>
              </p>
            </div>
            <p className="text-[11.5px] text-muted">
              {monthLabel(month)} · {confirmCount} recipient(s) · {confirmParts} part(s)
            </p>
            <ul className="max-h-64 space-y-2 overflow-y-auto pr-0.5">
              {confirmList.map((draft) => (
                <li key={draft.key}>
                  <PreviewBox draft={draft} />
                </li>
              ))}
            </ul>
          </div>
        ) : null}
      </Modal>
    </section>
  );
}

function simLabel(sim: { slotIndex?: number; carrierName?: string; displayName?: string }): string {
  const parts: string[] = [];
  if (sim.displayName) parts.push(sim.displayName);
  else if (sim.carrierName) parts.push(sim.carrierName);
  if (Number.isFinite(Number(sim.slotIndex))) parts.push(`SIM ${Number(sim.slotIndex) + 1}`);
  return parts.join(' · ') || 'Selected SIM';
}

function Notice({ tone, children }: { tone: 'amber' | 'red'; children: React.ReactNode }) {
  return (
    <p
      role="alert"
      className={clsx(
        'rounded-xl border px-3 py-2.5 text-[11.5px] leading-relaxed',
        tone === 'amber'
          ? 'border-warn/30 bg-warn-soft text-warn'
          : 'border-danger/30 bg-danger-soft text-danger',
      )}
    >
      {children}
    </p>
  );
}

function Info({ label, value }: { label: string; value: string }) {
  return (
    <div className="min-w-0 rounded-lg border border-line bg-neutral-50/70 px-2.5 py-1.5">
      <p className="text-[10px] font-semibold uppercase tracking-[0.08em] text-muted">{label}</p>
      <p className="truncate text-[12px] font-medium text-ink-soft" title={value}>
        {value}
      </p>
    </div>
  );
}

function TabButton({
  active,
  onClick,
  icon,
  label,
}: {
  active: boolean;
  onClick: () => void;
  icon: React.ReactNode;
  label: string;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-pressed={active}
      className={clsx(
        'tap inline-flex h-8 items-center gap-1.5 rounded-full border px-2.5 text-[11.5px] font-semibold',
        active
          ? 'border-brand/50 bg-brand text-[#04231b]'
          : 'border-line bg-surface text-ink-soft hover:border-brand/40 hover:text-brand',
      )}
    >
      {icon}
      {label}
    </button>
  );
}

function CountChip({
  label,
  value,
  tone,
}: {
  label: string;
  value: number;
  tone: 'neutral' | 'blue' | 'green' | 'red';
}) {
  const tones = {
    neutral: 'border-line bg-neutral-50 text-ink-soft',
    blue: 'border-accent/25 bg-accent-soft text-accent',
    green: 'border-success/25 bg-success-soft text-success',
    red: 'border-danger/30 bg-danger-soft text-danger',
  };
  return (
    <div className={clsx('rounded-lg border px-2.5 py-1.5 text-center', tones[tone])}>
      <p className="num text-[15px] font-bold leading-tight">{value}</p>
      <p className="text-[10px] font-semibold leading-tight opacity-80">{label}</p>
    </div>
  );
}

function PreviewBox({ draft }: { draft: Draft }) {
  return (
    <div className="rounded-xl border border-line bg-surface px-3 py-2.5">
      <div className="flex flex-wrap items-baseline justify-between gap-1">
        <span className="text-[12px] font-semibold text-ink">
          {draft.studentName || 'Recipient'}
        </span>
        <span className="num text-[11px] text-muted">
          {maskPhone(draft.phone || draft.rawPhone)} · {smsPartCount(draft.message)} part(s)
        </span>
      </div>
      <p className="mt-1 whitespace-pre-line text-[12px] leading-relaxed text-ink-soft">
        {draft.message}
      </p>
    </div>
  );
}

function LogRow({
  log,
  retrying,
  onRetry,
  expanded = false,
  onToggle,
}: {
  log: SmsJobRecord;
  retrying: boolean;
  onRetry: () => void;
  expanded?: boolean;
  onToggle?: () => void;
}) {
  const status = (log.status ?? 'pending') as SmsStatus;
  const canRetry = status === 'failed' && Boolean(log.jobId) && (log.manualRetries ?? 0) < 2;
  const created = log.createdAt ? formatDateTime(log.createdAt) : '—';
  return (
    <div className="rounded-lg border border-line bg-surface px-2.5 py-2">
      <div className="flex flex-wrap items-start justify-between gap-1.5">
        <div className="min-w-0">
          <p className="truncate text-[12px] font-semibold text-ink">
            {log.studentName || 'SMS'} · <span className="num font-normal text-muted">{maskPhone(log.phone ?? '')}</span>
          </p>
          <p className="mt-0.5 flex flex-wrap items-center gap-1.5 text-[10.5px] text-muted">
            <Clock className="size-3" aria-hidden />
            {created}
            <span>· {SMS_CATEGORY_LABEL[log.category ?? 'custom'] ?? 'SMS'}</span>
            {log.retryCount ? <span>· retries {log.retryCount}</span> : null}
          </p>
        </div>
        <div className="flex shrink-0 items-center gap-1.5">
          <Badge tone={logTone[status]} dot>
            {SMS_STATUS_LABEL[status]}
          </Badge>
          {canRetry ? (
            <Button size="sm" variant="ghost" onClick={onRetry} disabled={retrying}>
              {retrying ? (
                <Loader2 className="size-3 animate-spin" aria-hidden />
              ) : (
                <RefreshCw className="size-3" aria-hidden />
              )}
              Retry
            </Button>
          ) : null}
        </div>
      </div>
      {!expanded ? (
        log.error ? (
          <p className="mt-1 flex items-start gap-1 text-[10.5px] leading-relaxed text-danger">
            <XCircle className="mt-0.5 size-3 shrink-0" aria-hidden />
            {log.error}
          </p>
        ) : status === 'delivered' ? (
          <p className="mt-1 flex items-center gap-1 text-[10.5px] text-success">
            <CheckCircle2 className="size-3" aria-hidden />
            Delivery report received{log.deliveredAt ? ` · ${formatDateTime(log.deliveredAt)}` : ''}
          </p>
        ) : null
      ) : null}
      {onToggle ? (
        <button
          type="button"
          onClick={onToggle}
          className="tap mt-1 text-[10.5px] font-semibold text-brand hover:underline"
        >
          {expanded ? 'Hide message' : 'Show message'}
        </button>
      ) : null}
      {expanded ? (
        <div className="mt-1.5 rounded-lg border border-line bg-neutral-50 px-2.5 py-2">
          <p className="whitespace-pre-line text-[11.5px] leading-relaxed text-ink-soft">
            {log.message || '(message text not recorded)'}
          </p>
          <p className="mt-1.5 text-[10.5px] text-muted">
            Status: {SMS_STATUS_LABEL[status]} · Message ID {log.messageId ?? '—'}
            {log.sentAt ? ` · Sent ${formatDateTime(log.sentAt)}` : ''}
            {log.deliveredAt ? ` · Delivered ${formatDateTime(log.deliveredAt)}` : ''}
            {log.error ? ` · ${log.error}` : ''}
          </p>
        </div>
      ) : null}
    </div>
  );
}
