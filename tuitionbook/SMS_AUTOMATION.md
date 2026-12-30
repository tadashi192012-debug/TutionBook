# TuitionBook SMS Automation

SMS automation that lets a teacher send SMS from the existing **TuitionBook PWA**
through their **own Android phone and SIM**. Teachers still use only the PWA.
The Android app is a small background companion with a one-time setup screen;
it has no dashboard and no student data.

The system does **not** use a paid SMS API. Every message is sent from the
teacher's SIM, so the mobile operator's SMS packages, charges and daily sending
limits apply. SMS is not free or unlimited.

---

## 1. What was added

### PWA (existing app, same design system)

| File | Purpose |
| --- | --- |
| `src/lib/firebase.ts` | Adds the Realtime Database URL (`databaseURL`) next to the existing Auth/Firestore config. Records still stay in IndexedDB. |
| `src/lib/sms.ts` | Shared helpers: RTDB listeners, Cloud Function callers, setup-state logic, phone validation, SMS part count, fee/attendance/payment message builders. |
| `src/components/sms/SmsAutomation.tsx` | The **SMS Setup** + **SMS Automation** sections on the existing Dashboard: Connect SMS Device, pairing code, device status, selected SIM, daily limit, Send fee reminders / attendance alerts / payment confirmations / custom SMS, message preview, confirmation with batch warning, sending progress, successful/failed list, Retry failed, SMS history. |
| `src/pages/Dashboard.tsx` | Renders `<SmsAutomation />` on the existing dashboard. No second teacher dashboard. |
| `.env.example` | Optional env values: `VITE_FIREBASE_DATABASE_URL`, `VITE_SMS_APK_URL`. |

### Secure backend (`functions/`, Node.js 20, Firebase Functions v2)

| Function | Type | Purpose |
| --- | --- | --- |
| `createDevicePairing` | callable (auth) | Creates a one-time 6-character pairing code for the signed-in teacher (10 min TTL). |
| `claimDevice` | callable (public, code-checked) | Companion exchanges a valid pairing code for a per-device Firebase custom token (claims `role=device`, `teacherId`, `deviceId`) and the device record. |
| `createSmsJobs` | callable (auth) | Validates teacher-device ownership, phone numbers, message text; enforces the daily limit (atomic counter); blocks duplicate message to the same number within 24 h; creates `/sms_jobs/{jobId}`, `/sms_queue/{teacherId}/{messageId}`, `/sms_logs/{teacherId}/{messageId}`; wakes the device with high-priority FCM. |
| `retrySmsJob` | callable (auth) | Re-queues a failed job, maximum 2 manual retries. |
| `notifySmsDevice` | RTDB trigger | Sends a high-priority data message to the teacher's paired device(s) when a queue item is created. |

Admin SDK credentials exist only inside Cloud Functions. They are never in the
APK or the PWA bundle.

### Realtime Database rules

`database.rules.json` (deployed with `firebase deploy --only database`):

- `/sms_pairing`, `/sms_dedupe`, `/sms_usage`: functions only, no client access.
- `/sms_jobs/{jobId}`: read by the owning teacher or the targeted device token.
  Clients cannot create jobs. A device token can only update its own job's
  `status`, `error`, `retryCount`, timestamps and `partCount`, and only when
  the job's `teacherId` and `deviceId` match its custom claims.
- `/sms_queue/{teacherId}`: read by teacher and that teacher's device. Writes
  only by functions (device may only set a queue item back to `pending`).
- `/sms_logs/{teacherId}`: read by teacher and that teacher's device; status
  fields writable only by that teacher's device token.
- `/teachers/{teacherId}`: read by teacher / own device. Device record writable
  by teacher or the matching device token. `smsSettings/dailyLimit` writable by
  the teacher only (1–1000).

### Android companion (`android-companion/`)

Kotlin Android project, application id `app.tuitionbook.smscompanion`.

- **Pairing**: teacher enters the 6-character code from the PWA; the app calls
  `claimDevice` and signs in with the returned Firebase custom token.
- **Permissions**: `SEND_SMS` and `READ_PHONE_STATE` (runtime, user-approved),
  `POST_NOTIFICATIONS` (Android 13+). No accessibility service is used.
- **SIM selection**: lists active SIMs with `SubscriptionManager`; the chosen
  SIM's subscription id is sent with every SMS (`SmsManager.createForSubscriptionId`
  on Android 12+, `getSmsManagerForSubscriptionId` below).
- **Sending**: `SmsManager.sendMultipartTextMessage` with per-part sent and
  delivery `PendingIntent`s. Bengali/English (Unicode) messages are split by
  the platform `divideMessage` (70/153 chars per part). Phone numbers are
  validated as Bangladesh mobile numbers.
- **Status**: `pending → processing → sent → delivered | failed`. `sent` means
  the phone handed the SMS to the radio/network (sent report OK). `delivered`
  is written **only** when the operator's delivery report arrives. A send
  function returning success never marks a message delivered.
- **Retries**: temporary failures (radio off, no service, operator rejection)
  go back to `pending` with growing delay (30 s, 60 s, 120 s) up to `maxRetries`
  (3). Permanent failures (invalid number, no SIM, permission missing,
  encoding error) go straight to `failed`. The PWA can retry a failed message
  twice. Infinite retries are impossible.
- **Duplicate protection**: unique job/message ids; server-side 24 h duplicate
  block; local processed-message set; atomic RTDB transaction claim
  (`pending → processing`) so concurrent workers/FCM wake-ups cannot send twice.
- **Offline**: Realtime Database disk persistence keeps pending jobs; the live
  listener resumes when the network returns. WorkManager periodic work (15 min)
  + one-time expedited work + boot receiver resume jobs after device restart.
- **FCM**: `CompanionMessagingService` receives `SMS_JOB` data messages and
  schedules a sync. No notification is shown; the app stays invisible in
  normal use.
- **Process death**: jobs left in `processing` for more than 5 minutes are
  recovered by `SmsJobProcessor.recoverStaleJobs` (marked `sent` if locally
  recorded, otherwise retried).
- **State published to PWA**: `/teachers/{teacherId}/devices/{deviceId}` with
  permissions, SIMs, selected SIM, `lastSeen` (heartbeat every 45 s),
  `lastSync`, daily count, FCM token, battery-optimisation flag, status
  (`connecting`, `ready`, `permission_denied`, `unsupported`).

The PWA derives the nine setup states from that record:
Not installed, Installation required, Permission required, SIM selection
required, Connecting, Connected, Disconnected, Permission denied, Unsupported
Android configuration.

---

## 2. One-time Firebase setup

Project used by the existing PWA: `tutu-2a34b`.

1. **Create the Realtime Database** (if it does not exist yet): Firebase
   Console → Build → Realtime Database → Create Database. Use the default
   location. If your database URL is not
   `https://tutu-2a34b-default-rtdb.firebaseio.com`, set `VITE_FIREBASE_DATABASE_URL`
   for the PWA and `RTDB_URL` in `functions/.env` for the functions.
2. **Enable Cloud Functions** (Blaze plan is required by Firebase).
3. **Deploy rules and functions** from the project root:

   ```bash
   cd functions && npm install
   cd ..
   npm install -g firebase-tools
   firebase login
   firebase deploy --only database,functions
   ```

   `firebase.json` and `.firebaserc` are already included.
4. **Register the Android app** in Firebase Console → Project settings → Your
   apps → Add app → Android:
   - Android package name: `app.tuitionbook.smscompanion`
   - No SHA certificate is needed (sign-in uses custom token, not Google
     Sign-In).
   - Download `google-services.json` and save it as
     `android-companion/app/google-services.json`
     (`app/google-services.json.example` shows the expected content).
   - Make sure the file contains `firebase_url` (Realtime Database URL).

No Firebase service account JSON is ever put into the Android app or PWA.

---

## 3. Build the Android companion APK

Requirements: Android Studio (recommended) or JDK 17 + Android SDK 35 + Gradle 8.9.

### With Android Studio

1. Open the `android-companion` folder.
2. Put the real `google-services.json` in `android-companion/app/`.
3. For a test build: **Build → Build App Bundle(s) / APK(s) → Build APK(s)**.
4. For a release APK: **Build → Generate Signed Bundle / APK → APK**, create or
   pick a keystore, choose `release`. Keep the keystore and passwords safe; do
   not commit them.

### With the command line

```bash
cd android-companion
# Generate the wrapper once if gradle is installed locally:
gradle wrapper --gradle-version 8.9
./gradlew assembleDebug          # debug APK for real-device testing
./gradlew assembleRelease        # unsigned release APK; sign it before installing
```

Output: `android-companion/app/build/outputs/apk/debug/app-debug.apk` (debug)
or `.../release/app-release-unsigned.apk` (sign with
`apksigner`/Android Studio before installing).

### Distribute the APK and link it in the PWA

1. Upload the built APK to a file host (for example GoFile) and copy its
   download link.
2. Build the PWA with `VITE_SMS_APK_URL` set to that link:

   ```bash
   cd tuitionbook
   npm ci
   VITE_SMS_APK_URL="https://your-download-link/app-release.apk" npm run build
   ```

   When the teacher presses **Connect SMS Device**, the PWA shows the pairing
   code and a **Download companion APK** button that opens the link in the
   phone browser. A web page cannot silently install an APK or grant Android
   permissions: the teacher opens the installer and approves the install and
   each permission on the phone. This is a normal user-initiated side-load.

### Default SMS app / Google Play note

- For an APK installed directly on the phone (side-load / enterprise / own
  phone), `SEND_SMS` is granted by the runtime permission dialog. Default
  SMS-handler status is **not** required and this app does **not** request the
  SMS role or use accessibility services to bypass permissions.
- Google Play restricts `SEND_SMS`. Publishing this companion on Play would
  require either Play's SMS permission policy approval for the declared use
  case, or making the app the default SMS handler (which needs full
  SMS_DELIVER/compose components and is a different product). That is not
  enabled here; direct APK distribution is the intended path.
- If you later decide to make it the default SMS app, show the implications to
  the teacher first: all SMS would be handled by the companion, it needs the
  full default-SMS component set, and Play review is stricter.

---

## 4. Teacher setup flow (first time)

1. Open the TuitionBook PWA and sign in (Firebase account required for SMS).
2. On the Dashboard, open **SMS Automation** → **Connect SMS Device**.
   State: *Installation required* while no phone has paired.
3. Install the companion APK on the Android phone that has the SIM (button in
   the pairing box, or install the APK file directly).
4. Open the companion, enter the 6-character code → **Connect device**.
5. Allow SMS and phone-state permissions (and notifications on Android 13+).
   *Permission required* / *Permission denied* until allowed.
6. Select the SIM to send from (dual-SIM phones) and press **Save selected
   SIM**. State: *SIM selection required* until chosen.
7. Return to TuitionBook. The status becomes *Connected*. Press **Return to
   TuitionBook** in the companion (it only moves the app to the background).
8. Optional but recommended: press **Battery optimisation settings** in the
   companion and allow the app to run without battery restrictions.

After this, the teacher sends SMS only from the PWA.

---

## 5. Sending SMS in the PWA

- **Fee reminders**: uses real students, guardian phone numbers, outstanding
  balance for the selected month, class name and billing month from IndexedDB.
  Same wording as the existing reminder builder (English or বাংলা). Preview
  → select → confirm → jobs created → sent by the phone.
- **Attendance alerts**: the current project has no attendance records (the old
  attendance table was dropped in database version 3). To avoid inventing
  data, the teacher ticks the students who were absent today; the SMS uses the
  real student name, class and date.
- **Payment confirmations**: built from real payment records of the selected
  month (amount, date, method, receipt number, student name, month).
- **Custom SMS**: phone number (validated) + message (max 1000 chars) with
  part count preview.
- Confirmation shows recipient count, SMS part count, selected SIM and a
  warning about operator charges; batches of 10+ messages or 20+ parts get a
  stronger warning.
- Progress and history come from `/sms_logs/{teacherId}` with real statuses:
  Pending, Processing, Sent, Delivered, Failed. Failed rows show the reason and
  a **Retry** button (max 2 manual retries).

---

## 6. Security model summary

- Teacher signs in with Firebase Auth; functions use `request.auth.uid`.
- Teacher–device ownership is checked on every job creation.
- The companion never receives a teacher password. It signs in with a custom
  token whose claims are `role=device`, `teacherId`, `deviceId`; rules use
  those claims to limit it to its own device and teacher's data.
- Pairing codes are single-use, expire after 10 minutes, and can only be
  claimed through the function.
- Phone numbers and messages are only readable by the owning teacher and their
  paired device. The PWA masks numbers in lists.
- Jobs are created only by the function (client writes are denied by rules).
- Daily limit (default 50, configurable 1–1000) is enforced in the function;
  the phone also has a local daily guard.
- Duplicate message to the same number within 24 h is rejected server-side.

---

## 7. Real-device acceptance tests

> **Status: not executed in this build environment.** The PWA was type-checked
> and built, and the functions file passes `node --check`. This environment has
> no Android SDK and no physical device, so the APK could not be compiled or
> run here. Every item below must be executed on real Android phone(s) before
> you treat it as complete. Do not report a test as passed until you see it on
> the device.

| # | Test | How to check | Pass condition |
| --- | --- | --- | --- |
| 1 | First-time installation | Fresh phone; install APK; pair with a code | Device appears in PWA, state moves Installation required → Permission required |
| 2 | Permission granting | Grant SEND_SMS and READ_PHONE_STATE in the dialog; also test Deny | Granted → proceeds; denied → state Permission denied; tapping again opens Android settings |
| 3 | Device registration | After pairing | `/teachers/{uid}/devices/{deviceId}` exists; PWA shows device name, last seen/sync; status Connected |
| 4 | Single-SIM sending | Send one custom SMS on a single-SIM phone | Status Pending → Processing → Sent; one SMS received; daily count +1 |
| 5 | Dual-SIM sending | Pick SIM 1, send, then pick SIM 2, send | SMS arrives from the chosen SIM each time; selected SIM shown in PWA |
| 6 | Bengali SMS | Send a Bengali reminder | Unicode message arrives intact, split correctly if >70 chars |
| 7 | English SMS | Send an English reminder | Message arrives, split correctly if >153 chars |
| 8 | Multiple recipients | "Send all" fee reminders for 3+ students | Each gets only their own message; progress shows each status |
| 9 | Screen-off background | Lock the screen, wait 2+ minutes, send from PWA | Message sends without opening the companion (or document the Doze delay) |
| 10 | Internet loss and reconnect | Turn off mobile data/Wi-Fi, queue a message, restore network | Job stays Pending offline; sends after reconnect |
| 11 | Device restart | Queue a message offline (or stop the process), restart the phone | WorkManager/boot receiver resumes processing |
| 12 | Duplicate prevention | Send the same text to the same number twice within 24 h; also tap Send twice quickly | Second attempt is rejected as duplicate; one SMS only |
| 13 | Failed handling | Use an invalid/inactive SIM or airplane mode | Status Failed with a readable reason; retry limit works (3 auto, 2 manual) |
| 14 | Delivery report | Send to a reachable number on a network that returns reports | Status becomes Delivered only after the report; if no report it stays Sent |
| 15 | Unauthorized rejection | From another account or with a device token, try to read/write another teacher's job/queue; call `createSmsJobs` without auth or with another teacher's deviceId | Permission denied / error; no job created |

Also verify: `firebase deploy --only database,functions` succeeds in your
project and the rules JSON is accepted by the Firebase console.

---

## 8. Known limitations (honest list)

- **No guaranteed instant background sending.** Android Doze, OEM battery
  managers and app-standby can delay WorkManager jobs. FCM high-priority data
  messages wake the app in most cases; battery-optimisation exemption helps.
  Test on each phone model you support (Xiaomi, Oppo, Vivo, Samsung battery
  managers are stricter).
- **Delivery reports are operator-dependent.** Some networks do not return a
  delivery report for all messages; those stay at **Sent**, never faked as
  Delivered.
- **Insufficient balance / operator rejection is only partly detectable.**
  Android exposes a generic failure code (sometimes with an operator error
  code). The UI reports the generic reason and suggests checking balance, SMS
  package or network. Exact "insufficient balance" text is not available on all
  devices.
- **Direct APK distribution only.** See the Play note above. The companion is
  not published on Google Play.
- **No attendance records exist in the project.** Attendance alerts require
  the teacher to select absent students; no attendance is invented.
- **Device must be online** for the PWA to show Connected and to start
  sending. Jobs stay queued while it is offline and resume on reconnect.
- **Daily limit** counts jobs created per teacher per Dhaka calendar day and is
  also guarded locally on the phone.

---

## 9. Files to deploy / keep together

```
tuitionbook/
  database.rules.json       # Realtime Database rules
  firebase.json             # functions + database + firestore config
  .firebaserc               # default project: tutu-2a34b
  functions/index.js        # secure backend functions
  functions/package.json
  src/lib/sms.ts            # PWA SMS client helpers
  src/components/sms/SmsAutomation.tsx
  android-companion/        # Kotlin Android companion project
  SMS_AUTOMATION.md         # this file
```
