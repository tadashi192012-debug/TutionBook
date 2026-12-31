/**
 * TuitionBook SMS automation — secure backend functions.
 *
 * The PWA never writes SMS jobs directly. It calls these functions, which:
 *  - verify the teacher's Firebase Auth session
 *  - verify the device belongs to that teacher
 *  - validate every phone number and message
 *  - enforce the teacher's daily sending limit
 *  - block duplicate messages to the same number within 24 hours
 *  - create /sms_jobs/{jobId} and /sms_queue/{teacherId}/{messageId}
 *  - wake the paired Android companion with a high-priority FCM data message
 *
 * Admin credentials stay inside Cloud Functions. They are never shipped in the
 * APK or the PWA bundle.
 */
const crypto = require('crypto');
const { onCall, HttpsError } = require('firebase-functions/v2/https');
const { onValueCreated } = require('firebase-functions/v2/database');
const { setGlobalOptions } = require('firebase-functions/v2');
const admin = require('firebase-admin');

admin.initializeApp();
setGlobalOptions({ region: 'us-central1', maxInstances: 20 });

const db = admin.database();

const DEFAULT_DAILY_LIMIT = 50;
const MAX_DAILY_LIMIT = 1000;
const MAX_BATCH = 300;
const MAX_MESSAGE_LENGTH = 1000;
const MAX_RETRIES = 3;
const MAX_MANUAL_RETRIES = 2;
const PAIRING_TTL_MS = 10 * 60 * 1000;
const DEDUPE_WINDOW_MS = 24 * 60 * 60 * 1000;
const CATEGORIES = new Set([
  'fee_reminder',
  'attendance_alert',
  'payment_confirmation',
  'custom',
]);
const PAIRING_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

/* ------------------------------ helpers ----------------------------- */

function dayKey(date = new Date()) {
  // Asia/Dhaka calendar day, matching the PWA.
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Dhaka',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(date);
}

/** Bangladesh mobile numbers only: 01[3-9]XXXXXXXX → +8801[3-9]XXXXXXXX. */
function normalizePhone(input) {
  if (typeof input !== 'string') return null;
  const digits = input.replace(/\D/g, '');
  if (!digits) return null;
  let local = '';
  if (digits.startsWith('880')) local = digits.slice(3);
  else if (digits.startsWith('0')) local = digits.slice(1);
  else if (digits.length === 10) local = digits;
  else return null;
  if (!/^1[3-9]\d{8}$/.test(local)) return null;
  return `+880${local}`;
}

/** Same split rule as Android SmsManager.divideMessage (70 chars Unicode, 153 GSM-7). */
function smsPartCount(message) {
  const unicode =
    /[^\u0000-\u007F\u00A0-\u00A4\u00A8\u00AB\u00AE\u00B0\u00B4\u00B9\u00BC-\u00BF\u20AC\u20AF]/.test(
      message,
    );
  const limit = unicode ? 70 : 153;
  return Math.max(1, Math.ceil(message.length / limit));
}

function cleanMessage(input) {
  if (typeof input !== 'string') return null;
  // Drop control characters except newline and tab; keep Unicode (Bangla).
  const text = input.replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, '').trim();
  if (!text) return null;
  if (text.length > MAX_MESSAGE_LENGTH) return null;
  return text;
}

function requireAuth(request) {
  if (!request.auth || !request.auth.uid) {
    throw new HttpsError('unauthenticated', 'Sign in to TuitionBook first.');
  }
  return request.auth;
}

function rtdbUrl() {
  const configured = process.env.RTDB_URL;
  if (configured) return configured;
  const appUrl = admin.app().options.databaseURL;
  if (appUrl) return appUrl;
  const projectId = process.env.GCLOUD_PROJECT || admin.app().options.projectId;
  return `https://${projectId}-default-rtdb.firebaseio.com`;
}

async function dailyLimitFor(teacherId) {
  const snap = await db.ref(`teachers/${teacherId}/smsSettings/dailyLimit`).get();
  const value = Number(snap.val());
  if (!Number.isFinite(value)) return DEFAULT_DAILY_LIMIT;
  return Math.min(MAX_DAILY_LIMIT, Math.max(1, Math.floor(value)));
}

async function fcmTokensForTeacher(teacherId) {
  const snap = await db.ref(`teachers/${teacherId}/devices`).get();
  const devices = snap.val() || {};
  const tokens = [];
  for (const device of Object.values(devices)) {
    if (device && typeof device.fcmToken === 'string' && device.fcmToken.length > 20) {
      tokens.push(device.fcmToken);
    }
  }
  return [...new Set(tokens)];
}

async function wakeTeacherDevices(teacherId, payload) {
  const tokens = await fcmTokensForTeacher(teacherId);
  if (!tokens.length) return;
  for (let i = 0; i < tokens.length; i += 500) {
    const batch = tokens.slice(i, i + 500);
    try {
      await admin.messaging().sendEachForMulticast({
        tokens: batch,
        data: payload,
        android: { priority: 'high', ttl: 60 * 60 * 1000 },
      });
    } catch (error) {
      console.error('FCM wake-up failed:', error.message);
    }
  }
}

/* --------------------------- device pairing -------------------------- */

exports.createDevicePairing = onCall({ cors: true }, async (request) => {
  const { uid } = requireAuth(request);
  const now = Date.now();

  for (let attempt = 0; attempt < 6; attempt += 1) {
    let code = '';
    for (let i = 0; i < 6; i += 1) {
      code += PAIRING_ALPHABET[crypto.randomInt(0, PAIRING_ALPHABET.length)];
    }
    const result = await db.ref(`sms_pairing/${code}`).transaction((current) => {
      if (current !== null) return; // code already used; try another
      return {
        teacherId: uid,
        createdAt: now,
        expiresAt: now + PAIRING_TTL_MS,
        used: false,
      };
    });
    if (result.committed) {
      return { code, expiresAt: now + PAIRING_TTL_MS };
    }
  }
  throw new HttpsError('resource-exhausted', 'Could not create a pairing code. Try again.');
});

exports.claimDevice = onCall({ cors: true }, async (request) => {
  const data = request.data || {};
  const code = String(data.code || '').trim().toUpperCase();
  if (!/^[A-Z2-9]{6}$/.test(code)) {
    throw new HttpsError('invalid-argument', 'Enter the 6-character pairing code from TuitionBook.');
  }
  const now = Date.now();
  const deviceId = `dev_${crypto.randomBytes(8).toString('hex')}`;

  const result = await db.ref(`sms_pairing/${code}`).transaction((current) => {
    if (!current) return;
    if (current.used) return;
    if (!current.expiresAt || current.expiresAt < now) return;
    return {
      ...current,
      used: true,
      usedAt: now,
      deviceId,
    };
  });

  if (!result.committed) {
    throw new HttpsError(
      'failed-precondition',
      'This pairing code is not valid, already used, or has expired. Create a new code in TuitionBook.',
    );
  }

  const pairing = result.snapshot.val();
  const teacherId = pairing.teacherId;
  if (!teacherId) {
    throw new HttpsError('failed-precondition', 'Pairing code has no teacher.');
  }

  const deviceUid = `device_${deviceId}`;
  try {
    await admin.auth().getUser(deviceUid);
  } catch {
    try {
      await admin.auth().createUser({ uid: deviceUid });
    } catch (error) {
      if (error.code !== 'auth/uid-already-exists') throw error;
    }
  }

  // Custom claims let the database rules prove this token is a paired device
  // of exactly this teacher, and restrict it to its own device record.
  const customToken = await admin.auth().createCustomToken(deviceUid, {
    role: 'device',
    teacherId,
    deviceId,
  });

  const limit = await dailyLimitFor(teacherId);
  const deviceName = String(data.deviceName || 'Android phone').slice(0, 80);
  await db.ref(`teachers/${teacherId}/devices/${deviceId}`).update({
    deviceId,
    teacherId,
    name: deviceName,
    androidVersion: String(data.androidVersion || ''),
    appVersion: String(data.appVersion || ''),
    pairedAt: now,
    lastSeen: now,
    lastSync: null,
    status: 'connecting',
    permissions: {
      sendSms: 'not_requested',
      readPhoneState: 'not_requested',
      notifications: 'not_requested',
    },
    selectedSimId: null,
    sims: {},
    dailySent: 0,
    dailyDate: dayKey(),
    batteryOptimizationIgnored: false,
  });

  return {
    customToken,
    teacherId,
    deviceId,
    rtdbUrl: rtdbUrl(),
    dailyLimit: limit,
  };
});

/* ---------------------------- job creation --------------------------- */

exports.createSmsJobs = onCall({ cors: true, timeoutSeconds: 60 }, async (request) => {
  const { uid } = requireAuth(request);
  const data = request.data || {};
  const deviceId = String(data.deviceId || '').trim();
  const messages = data.messages;

  if (!deviceId) {
    throw new HttpsError('failed-precondition', 'Connect an SMS device first.');
  }
  if (!Array.isArray(messages) || messages.length === 0) {
    throw new HttpsError('invalid-argument', 'No SMS messages were provided.');
  }
  if (messages.length > MAX_BATCH) {
    throw new HttpsError(
      'invalid-argument',
      `Too many messages in one batch (maximum ${MAX_BATCH}).`,
    );
  }

  // Teacher–device ownership check.
  const deviceSnap = await db.ref(`teachers/${uid}/devices/${deviceId}`).get();
  if (!deviceSnap.exists() || deviceSnap.val().teacherId !== uid) {
    throw new HttpsError('permission-denied', 'This device is not paired with your account.');
  }

  const limit = await dailyLimitFor(uid);
  const today = dayKey();
  const now = Date.now();

  // Validate each request first, before reserving quota.
  const validated = [];
  const rejected = [];
  const seenPhones = new Set();

  messages.forEach((item, index) => {
    const raw = item && typeof item === 'object' ? item : {};
    const phone = normalizePhone(raw.phone);
    const message = cleanMessage(raw.message);
    const category = CATEGORIES.has(raw.category) ? raw.category : 'custom';
    const label = typeof raw.studentName === 'string' ? raw.studentName.slice(0, 80) : '';
    if (!phone) {
      rejected.push({
        phone: String(raw.phone || ''),
        studentName: label,
        reason: 'Invalid Bangladesh mobile number.',
      });
      return;
    }
    if (!message) {
      rejected.push({
        phone,
        studentName: label,
        reason: 'Message is empty or longer than 1000 characters.',
      });
      return;
    }
    // Same number twice in one batch: keep the first only.
    const batchKey = `${phone}|${message}`;
    if (seenPhones.has(batchKey)) {
      rejected.push({
        phone,
        studentName: label,
        reason: 'Duplicate message to the same number in this batch.',
      });
      return;
    }
    seenPhones.add(batchKey);
    validated.push({
      index,
      phone,
      message,
      category,
      studentId: typeof raw.studentId === 'string' ? raw.studentId.slice(0, 120) : null,
      studentName: label || null,
      parts: smsPartCount(message),
    });
  });

  // Reserve daily quota atomically.
  const usageRef = db.ref(`sms_usage/${uid}/${today}`);
  let granted = 0;
  let usageAfter = 0;
  await usageRef.transaction((current) => {
    const used = Number(current) || 0;
    const allowed = Math.max(0, Math.min(validated.length, limit - used));
    granted = allowed;
    usageAfter = used + allowed;
    if (allowed === 0) return; // abort: nothing allowed
    return usageAfter;
  });

  const accepted = validated.slice(0, granted);
  for (const item of validated.slice(granted)) {
    rejected.push({
      phone: item.phone,
      studentName: item.studentName,
      reason: `Daily sending limit reached (${limit} messages per day).`,
    });
  }

  const created = [];
  const updates = {};

  for (const item of accepted) {
    const jobId = db.ref('sms_jobs').push().key;
    const messageId = db.ref(`sms_queue/${uid}`).push().key;

    // Duplicate protection: identical message to the same number within 24h.
    const dedupeKey = crypto
      .createHash('sha256')
      .update(`${uid}|${item.phone}|${item.message}`)
      .digest('hex');
    const dedupeRef = db.ref(`sms_dedupe/${uid}/${dedupeKey}`);
    let duplicate = false;
    const dedupeResult = await dedupeRef.transaction((current) => {
      if (current && now - Number(current.createdAt || 0) < DEDUPE_WINDOW_MS) {
        duplicate = true;
        return; // abort, keep existing record
      }
      duplicate = false;
      return { createdAt: now, jobId };
    });

    if (duplicate || !dedupeResult.committed) {
      rejected.push({
        phone: item.phone,
        studentName: item.studentName,
        reason: 'Duplicate: the same message was already sent to this number in the last 24 hours.',
      });
      // Return the quota slot that was reserved for this rejected message.
      await usageRef.transaction((current) => {
        const used = Number(current) || 0;
        const next = Math.max(0, used - 1);
        usageAfter = next;
        return next;
      });
      continue;
    }

    const job = {
      jobId,
      messageId,
      teacherId: uid,
      deviceId,
      phone: item.phone,
      message: item.message,
      category: item.category,
      studentId: item.studentId,
      studentName: item.studentName,
      status: 'pending',
      retryCount: 0,
      maxRetries: MAX_RETRIES,
      manualRetries: 0,
      partCount: item.parts,
      createdAt: now,
      createdBy: uid,
      updatedAt: now,
      error: null,
    };

    updates[`sms_jobs/${jobId}`] = job;
    updates[`sms_logs/${uid}/${messageId}`] = {
      jobId,
      messageId,
      teacherId: uid,
      deviceId,
      phone: item.phone,
      message: item.message,
      category: item.category,
      studentId: item.studentId,
      studentName: item.studentName,
      status: 'pending',
      retryCount: 0,
      manualRetries: 0,
      partCount: item.parts,
      createdAt: now,
      updatedAt: now,
      error: null,
    };
    updates[`sms_queue/${uid}/${messageId}`] = {
      jobId,
      messageId,
      teacherId: uid,
      deviceId,
      phone: item.phone,
      message: item.message,
      parts: item.parts,
      status: 'pending',
      createdAt: now,
      nextAttemptAt: now,
    };

    created.push({ jobId, messageId, phone: item.phone, parts: item.parts });
  }

  if (Object.keys(updates).length > 0) {
    await db.ref().update(updates);
    // Real-time wake-up for the companion (WorkManager also polls).
    await wakeTeacherDevices(uid, {
      type: 'SMS_JOB',
      teacherId: uid,
      count: String(created.length),
    });
  }

  return { created, rejected, dailyLimit: limit, dailyUsed: usageAfter };
});

/* ------------------------------- retry ------------------------------- */

exports.retrySmsJob = onCall({ cors: true }, async (request) => {
  const { uid } = requireAuth(request);
  const jobId = String((request.data || {}).jobId || '').trim();
  if (!jobId) throw new HttpsError('invalid-argument', 'Missing job id.');

  const jobRef = db.ref(`sms_jobs/${jobId}`);
  let updatedJob = null;

  const result = await jobRef.transaction((current) => {
    if (!current) return;
    if (current.teacherId !== uid) return;
    if (current.status !== 'failed') return;
    const manualRetries = Number(current.manualRetries) || 0;
    if (manualRetries >= MAX_MANUAL_RETRIES) return;
    const next = {
      ...current,
      status: 'pending',
      retryCount: 0,
      manualRetries: manualRetries + 1,
      error: null,
      updatedAt: Date.now(),
    };
    updatedJob = next;
    return next;
  });

  if (!result.committed || !updatedJob) {
    throw new HttpsError(
      'failed-precondition',
      'This message cannot be retried. It is not failed, or it was already retried twice.',
    );
  }

  const messageId = updatedJob.messageId;
  const updates = {};
  updates[`sms_logs/${uid}/${messageId}/status`] = 'pending';
  updates[`sms_logs/${uid}/${messageId}/retryCount`] = 0;
  updates[`sms_logs/${uid}/${messageId}/manualRetries`] = updatedJob.manualRetries;
  updates[`sms_logs/${uid}/${messageId}/error`] = null;
  updates[`sms_logs/${uid}/${messageId}/updatedAt`] = Date.now();
  updates[`sms_queue/${uid}/${messageId}/status`] = 'pending';
  updates[`sms_queue/${uid}/${messageId}/nextAttemptAt`] = Date.now();
  await db.ref().update(updates);

  await wakeTeacherDevices(uid, {
    type: 'SMS_JOB',
    teacherId: uid,
    count: '1',
  });

  return { ok: true };
});

/* --------------------------- FCM wake-up ---------------------------- */

exports.notifySmsDevice = onValueCreated(
  { ref: '/sms_queue/{teacherId}/{messageId}' },
  async (event) => {
    const teacherId = event.params.teacherId;
    const messageId = event.params.messageId;
    if (!teacherId || !messageId) return;
    await wakeTeacherDevices(teacherId, {
      type: 'SMS_JOB',
      teacherId,
      messageId,
    });
  },
);
