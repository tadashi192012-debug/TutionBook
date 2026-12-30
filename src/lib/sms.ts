/**
 * SMS automation — shared client helpers for the PWA side.
 *
 * The browser never sends SMS. It creates authorised jobs through Cloud
 * Functions, watches the paired Android companion in Realtime Database, and
 * reads sending results from /sms_logs/{teacherId}. The phone owner's SIM is
 * the only sender; every message costs what the mobile operator charges.
 */
import { getDatabase, onValue, ref, set, type Database } from 'firebase/database';
import { getFunctions, httpsCallable } from 'firebase/functions';
import { firebaseApp, auth } from './firebase';
import { buildReminder } from './reminders';
import { formatDate, monthLabel, todayISO } from './date';
import { formatMoney } from './money';
import { METHOD_LABEL } from '../components/ui/Badge';
import type { AppSettings, Payment, Student } from './types';

export const DEFAULT_DAILY_LIMIT = 50;
export const MAX_DAILY_LIMIT = 1000;

export type SmsStatus = 'pending' | 'processing' | 'sent' | 'delivered' | 'failed';
export type SmsCategory = 'fee_reminder' | 'attendance_alert' | 'payment_confirmation' | 'custom';

export const SMS_CATEGORY_LABEL: Record<SmsCategory, string> = {
  fee_reminder: 'Fee reminder',
  attendance_alert: 'Attendance alert',
  payment_confirmation: 'Payment confirmation',
  custom: 'Custom SMS',
};

export const SMS_STATUS_LABEL: Record<SmsStatus, string> = {
  pending: 'Pending',
  processing: 'Processing',
  sent: 'Sent',
  delivered: 'Delivered',
  failed: 'Failed',
};

export type PermissionState = 'granted' | 'denied' | 'not_requested';

export interface SimInfo {
  subscriptionId: number;
  slotIndex: number;
  carrierName?: string;
  displayName?: string;
}

export interface DevicePermissions {
  sendSms?: PermissionState;
  readPhoneState?: PermissionState;
  notifications?: PermissionState;
}

export interface DeviceInfo {
  deviceId: string;
  teacherId?: string;
  name?: string;
  androidVersion?: string;
  appVersion?: string;
  pairedAt?: number;
  lastSeen?: number;
  lastSync?: number;
  /** connecting | ready | permission_denied | unsupported */
  status?: string;
  permissions?: DevicePermissions;
  sims?: Record<string, SimInfo> | SimInfo[];
  selectedSimId?: number | null;
  dailySent?: number;
  dailyDate?: string;
  fcmToken?: string;
  batteryOptimizationIgnored?: boolean;
}

export interface SmsJobRecord {
  jobId?: string;
  messageId?: string;
  teacherId?: string;
  deviceId?: string;
  phone?: string;
  message?: string;
  category?: SmsCategory;
  studentId?: string | null;
  studentName?: string | null;
  status?: SmsStatus;
  retryCount?: number;
  maxRetries?: number;
  manualRetries?: number;
  createdAt?: number;
  updatedAt?: number;
  sentAt?: number;
  deliveredAt?: number;
  error?: string | null;
  partCount?: number;
}

/* ------------------------------ database ---------------------------- */

let cachedDb: Database | null = null;

/** Realtime Database for SMS only; null when Firebase is not configured. */
export function smsDb(): Database | null {
  if (!firebaseApp) return null;
  if (!cachedDb) {
    try {
      cachedDb = getDatabase(firebaseApp);
    } catch {
      cachedDb = null;
    }
  }
  return cachedDb;
}

export function watchTeacherDevices(
  teacherId: string,
  onChange: (devices: DeviceInfo[]) => void,
  onError?: (message: string) => void,
): () => void {
  const database = smsDb();
  if (!database) {
    onChange([]);
    return () => undefined;
  }
  return onValue(
    ref(database, `teachers/${teacherId}/devices`),
    (snapshot) => {
      const value = snapshot.val() as Record<string, DeviceInfo> | null;
      const list = value
        ? Object.entries(value).map(([deviceId, device]) => ({ ...device, deviceId }))
        : [];
      list.sort((a, b) => (b.lastSeen ?? 0) - (a.lastSeen ?? 0));
      onChange(list);
    },
    (error) => onError?.(explainRtdbError(error)),
  );
}

export function watchSmsLogs(
  teacherId: string,
  onChange: (logs: SmsJobRecord[]) => void,
  onError?: (message: string) => void,
): () => void {
  const database = smsDb();
  if (!database) {
    onChange([]);
    return () => undefined;
  }
  return onValue(
    ref(database, `sms_logs/${teacherId}`),
    (snapshot) => {
      const value = snapshot.val() as Record<string, SmsJobRecord> | null;
      const list = value
        ? Object.entries(value).map(([messageId, entry]) => ({ ...entry, messageId }))
        : [];
      list.sort((a, b) => (b.createdAt ?? 0) - (a.createdAt ?? 0));
      onChange(list.slice(0, 200));
    },
    (error) => onError?.(explainRtdbError(error)),
  );
}

export function watchDailyLimit(
  teacherId: string,
  onChange: (limit: number) => void,
): () => void {
  const database = smsDb();
  if (!database) return () => undefined;
  return onValue(
    ref(database, `teachers/${teacherId}/smsSettings/dailyLimit`),
    (snapshot) => {
      const value = Number(snapshot.val());
      onChange(
        Number.isFinite(value) && value >= 1 && value <= MAX_DAILY_LIMIT ? value : DEFAULT_DAILY_LIMIT,
      );
    },
    () => onChange(DEFAULT_DAILY_LIMIT),
  );
}

export async function saveDailyLimit(teacherId: string, limit: number): Promise<void> {
  const database = smsDb();
  if (!database) throw new Error('Realtime Database is not configured in this build.');
  const clean = Math.round(limit);
  if (!Number.isFinite(clean) || clean < 1 || clean > MAX_DAILY_LIMIT) {
    throw new Error(`Daily limit must be between 1 and ${MAX_DAILY_LIMIT}.`);
  }
  await set(ref(database, `teachers/${teacherId}/smsSettings/dailyLimit`), clean);
}

export function explainRtdbError(error: unknown): string {
  const message = error instanceof Error ? error.message : String(error ?? '');
  if (/permission|PERMISSION_DENIED/i.test(message)) {
    return 'Realtime Database refused this read. Check that the database rules are deployed and that you are signed in.';
  }
  if (/network|disconnect|offline/i.test(message)) {
    return 'No internet right now. SMS status updates when the connection returns.';
  }
  return message || 'Could not reach the SMS service.';
}

export function explainCallableError(error: unknown): string {
  const code = (error as { code?: string } | null)?.code ?? '';
  const message = (error as { message?: string } | null)?.message ?? '';
  if (code === 'functions/unauthenticated') {
    return 'Sign in to TuitionBook first. SMS jobs need your teacher account.';
  }
  if (code === 'functions/not-found' || code === 'functions/unimplemented') {
    return 'The SMS backend functions are not deployed yet. Deploy the functions folder, then try again.';
  }
  if (code === 'functions/failed-precondition') {
    return message || 'Connect an SMS device before sending.';
  }
  if (code === 'functions/invalid-argument' || code === 'functions/permission-denied') {
    return message || 'This SMS request was rejected.';
  }
  if (code === 'functions/unavailable' || code === 'functions/deadline-exceeded') {
    return 'No internet or the SMS service is busy. Your data is safe — try again.';
  }
  return message || 'The SMS service could not be reached. Try again.';
}

/* ------------------------------ callables --------------------------- */

export interface PairingResult {
  code: string;
  expiresAt: number;
}

function functionsInstance() {
  if (!firebaseApp) throw new Error('Firebase is not configured in this build.');
  return getFunctions(firebaseApp);
}

export async function createDevicePairing(): Promise<PairingResult> {
  const fn = httpsCallable<Record<string, never>, PairingResult>(
    functionsInstance(),
    'createDevicePairing',
  );
  const result = await fn({});
  return result.data;
}

export interface OutgoingSms {
  phone: string;
  message: string;
  category: SmsCategory;
  studentId?: string | null;
  studentName?: string | null;
}

export interface CreatedJob {
  jobId: string;
  messageId: string;
  phone: string;
  parts: number;
}

export interface RejectedJob {
  phone: string;
  studentName?: string | null;
  reason: string;
}

export interface CreateSmsJobsResult {
  created: CreatedJob[];
  rejected: RejectedJob[];
  dailyLimit: number;
  dailyUsed: number;
}

export async function createSmsJobs(
  deviceId: string,
  messages: OutgoingSms[],
): Promise<CreateSmsJobsResult> {
  const fn = httpsCallable<{ deviceId: string; messages: OutgoingSms[] }, CreateSmsJobsResult>(
    functionsInstance(),
    'createSmsJobs',
  );
  const result = await fn({ deviceId, messages });
  return result.data;
}

export async function retrySmsJob(jobId: string): Promise<void> {
  const fn = httpsCallable<{ jobId: string }, { ok: boolean }>(functionsInstance(), 'retrySmsJob');
  await fn({ jobId });
}

/** Current Firebase user id for the signed-in teacher, or null. */
export function currentTeacherId(): string | null {
  return auth?.currentUser?.uid ?? null;
}

/* ------------------------------ helpers ----------------------------- */

/** Bangladesh mobile numbers only: 01[3-9]XXXXXXXX → +8801[3-9]XXXXXXXX. */
export function normalizeSmsPhone(input: string): string | null {
  const digits = input.replace(/[^\d]/g, '');
  if (!digits) return null;
  let local = '';
  if (digits.startsWith('880')) local = digits.slice(3);
  else if (digits.startsWith('0')) local = digits.slice(1);
  else if (digits.length === 10) local = digits;
  else return null;
  if (!/^1[3-9]\d{8}$/.test(local)) return null;
  return `+880${local}`;
}

export function prettyPhone(phone: string): string {
  const digits = phone.replace(/[^\d]/g, '');
  const local = digits.startsWith('880') ? `0${digits.slice(3)}` : digits;
  return local.length === 11 ? `${local.slice(0, 5)}-${local.slice(5)}` : phone;
}

/** Hide the middle digits in lists; full numbers stay in the teacher's own data. */
export function maskPhone(phone: string): string {
  const digits = phone.replace(/[^\d]/g, '');
  if (digits.length < 4) return '••••';
  return `${digits.slice(0, 5)}••••${digits.slice(-2)}`;
}

/** Mirrors SmsManager.divideMessage(): 70 chars for Unicode, 153 for GSM-7. */
export function smsPartCount(message: string): number {
  if (!message) return 0;
  const unicode = /[^\u0000-\u007F\u00A0-\u00A4\u00A8\u00AB\u00AE\u00B0\u00B4\u00B9\u00BC-\u00BF\u20AC\u20AF]/.test(
    message,
  );
  const limit = unicode ? 70 : 153;
  return Math.max(1, Math.ceil(message.length / limit));
}

export type SmsSetupState =
  | 'not_installed'
  | 'installation_required'
  | 'permission_required'
  | 'sim_selection_required'
  | 'connecting'
  | 'connected'
  | 'disconnected'
  | 'permission_denied'
  | 'unsupported';

export interface SetupAssessment {
  state: SmsSetupState;
  device: DeviceInfo | null;
  online: boolean;
  selectedSim: SimInfo | null;
  sims: SimInfo[];
}

function deviceSims(device: DeviceInfo): SimInfo[] {
  const raw = device.sims;
  if (!raw) return [];
  const list = Array.isArray(raw) ? raw : Object.values(raw);
  return list
    .filter((sim): sim is SimInfo => Boolean(sim) && Number.isFinite(Number(sim.subscriptionId)))
    .map((sim) => ({ ...sim, subscriptionId: Number(sim.subscriptionId) }));
}

export function assessSetup(
  devices: DeviceInfo[],
  pairingPending: boolean,
  now = Date.now(),
): SetupAssessment {
  const device = devices[0] ?? null;
  if (!device) {
    return {
      state: pairingPending ? 'installation_required' : 'not_installed',
      device: null,
      online: false,
      selectedSim: null,
      sims: [],
    };
  }
  const sims = deviceSims(device);
  const selectedSim =
    device.selectedSimId === null || device.selectedSimId === undefined
      ? null
      : sims.find((sim) => sim.subscriptionId === Number(device.selectedSimId)) ?? null;
  const online = Boolean(device.lastSeen && now - device.lastSeen < 120_000);

  if (device.status === 'unsupported') {
    return { state: 'unsupported', device, online: false, selectedSim, sims };
  }
  if (
    device.permissions?.sendSms === 'denied' ||
    device.permissions?.readPhoneState === 'denied' ||
    device.status === 'permission_denied'
  ) {
    return { state: 'permission_denied', device, online, selectedSim, sims };
  }
  if (device.permissions?.sendSms !== 'granted') {
    return { state: 'permission_required', device, online, selectedSim, sims };
  }
  if (device.permissions?.readPhoneState !== 'granted') {
    return { state: 'permission_required', device, online, selectedSim, sims };
  }
  if (sims.length > 0 && !selectedSim) {
    return { state: 'sim_selection_required', device, online, selectedSim, sims };
  }
  if (!online) {
    return { state: 'disconnected', device, online: false, selectedSim, sims };
  }
  if (device.status !== 'ready') {
    return { state: 'connecting', device, online, selectedSim, sims };
  }
  return { state: 'connected', device, online, selectedSim, sims };
}

export const SETUP_STATE_TITLE: Record<SmsSetupState, string> = {
  not_installed: 'Not installed',
  installation_required: 'Installation required',
  permission_required: 'Permission required',
  sim_selection_required: 'SIM selection required',
  connecting: 'Connecting',
  connected: 'Connected',
  disconnected: 'Disconnected',
  permission_denied: 'Permission denied',
  unsupported: 'Unsupported Android configuration',
};

export const SETUP_STATE_HELP: Record<SmsSetupState, string> = {
  not_installed:
    'No SMS companion is connected yet. Start the one-time setup to pair the Android phone that will send SMS from its own SIM.',
  installation_required:
    'Install the TuitionBook SMS Companion app on the Android phone, open it once and enter the pairing code shown here.',
  permission_required:
    'Open the TuitionBook SMS Companion on the phone and allow the SMS and phone-state permissions it asks for.',
  sim_selection_required:
    'Open the TuitionBook SMS Companion on the phone and choose the SIM that should send the messages.',
  connecting: 'The phone is paired and finishing its setup. Keep it online for a moment.',
  connected: 'The Android phone is ready. You can send SMS from here without opening the companion app.',
  disconnected:
    'The paired phone has not reported recently. Check that it is on, has internet, and that the companion app is not force-stopped.',
  permission_denied:
    'A required permission was denied on the phone. Open the companion app and allow SMS permission in Android settings.',
  unsupported:
    'This Android phone cannot send SMS for TuitionBook (no telephony support or no active SIM). Try another Android phone with a SIM.',
};

/* --------------------------- message builders ----------------------- */

const BN_DIGITS: Record<string, string> = {
  '0': '০',
  '1': '১',
  '2': '২',
  '3': '৩',
  '4': '৪',
  '5': '৫',
  '6': '৬',
  '7': '৭',
  '8': '৮',
  '9': '৯',
};

function toBn(value: string | number): string {
  return String(value).replace(/\d/g, (digit) => BN_DIGITS[digit] ?? digit);
}

export function buildFeeReminderSms(input: {
  student: Student;
  className: string;
  month: string;
  outstanding: number;
  settings: AppSettings;
  language: 'en' | 'bn';
}): string {
  return buildReminder({
    student: input.student,
    guardianName: input.student.guardianName,
    className: input.className === '—' ? '' : input.className,
    month: input.month,
    outstanding: input.outstanding,
    settings: input.settings,
    language: input.language,
  });
}

export function buildAttendanceAlertSms(input: {
  student: Student;
  className: string;
  settings: AppSettings;
  language: 'en' | 'bn';
  date?: string;
}): string {
  const { student, className, settings, language } = input;
  const date = input.date ?? todayISO();
  const institute = settings.instituteName || settings.tutorName || 'Tuition';
  const contact = settings.phone.trim();
  const cleanClass = className && className !== '—' ? className : '';
  if (language === 'bn') {
    const lines = [
      `আসসালামু আলাইকুম, ${student.guardianName || 'অভিভাবক'}।`,
      `${institute} থেকে জানানো হচ্ছে — ${student.name}${cleanClass ? ` (${cleanClass})` : ''} আজ ${toBn(formatDate(date))} তারিখে ক্লাসে অনুপস্থিত ছিল।`,
    ];
    if (contact) lines.push(`যোগাযোগ: ${contact}`);
    lines.push('ধন্যবাদ।');
    return lines.join('\n');
  }
  const lines = [
    `Assalamu alaikum, ${student.guardianName || 'Guardian'}.`,
    `This is an attendance alert from ${institute}: ${student.name}${cleanClass ? ` (${cleanClass})` : ''} was marked absent on ${formatDate(date)}.`,
  ];
  if (contact) lines.push(`Contact: ${contact}`);
  lines.push('Thank you.');
  return lines.join('\n');
}

export function buildPaymentConfirmationSms(input: {
  student: Student;
  className: string;
  payment: Payment;
  settings: AppSettings;
  language: 'en' | 'bn';
}): string {
  const { student, className, payment, settings, language } = input;
  const institute = settings.instituteName || settings.tutorName || 'Tuition';
  const contact = settings.phone.trim();
  const cleanClass = className && className !== '—' ? className : '';
  const amount = formatMoney(payment.amount);
  const paidDate = formatDate(payment.paidAt);
  const monthText = monthLabel(payment.month, language);
  const method = METHOD_LABEL[payment.method] ?? payment.method;
  if (language === 'bn') {
    const lines = [
      `আসসালামু আলাইকুম, ${student.guardianName || 'অভিভাবক'}।`,
      `${institute} — ${student.name}${cleanClass ? ` (${cleanClass})` : ''} এর ${monthText} মাসের টিউশন ফি ${toBn(formatMoney(payment.amount))} গ্রহণ করা হয়েছে। তারিখ: ${toBn(paidDate)}, মাধ্যম: ${method}।`,
    ];
    if (payment.receiptNo) lines.push(`রসিদ নম্বর: ${payment.receiptNo}`);
    if (contact) lines.push(`যোগাযোগ: ${contact}`);
    lines.push('ধন্যবাদ।');
    return lines.join('\n');
  }
  const lines = [
    `Assalamu alaikum, ${student.guardianName || 'Guardian'}.`,
    `${institute} has received the ${monthText} tuition fee of ${amount} for ${student.name}${cleanClass ? ` (${cleanClass})` : ''} on ${paidDate} (${method}).`,
  ];
  if (payment.receiptNo) lines.push(`Receipt: ${payment.receiptNo}`);
  if (contact) lines.push(`Contact: ${contact}`);
  lines.push('Thank you.');
  return lines.join('\n');
}
