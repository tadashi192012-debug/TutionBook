package app.tuitionbook.smscompanion.work

import android.content.Context
import androidx.work.BackoffPolicy
import androidx.work.Constraints
import androidx.work.ExistingPeriodicWorkPolicy
import androidx.work.ExistingWorkPolicy
import androidx.work.NetworkType
import androidx.work.OneTimeWorkRequestBuilder
import androidx.work.OutOfQuotaPolicy
import androidx.work.PeriodicWorkRequestBuilder
import androidx.work.WorkManager
import java.util.concurrent.TimeUnit

/**
 * WorkManager jobs for durable background sync. Android may delay these jobs
 * (Doze, battery limits); they are a safety net next to the FCM wake-up and
 * the live listener.
 */
object WorkScheduler {
    private const val PERIODIC_WORK = "sms_periodic_sync"
    private const val NOW_WORK = "sms_now_sync"
    private const val RETRY_WORK = "sms_retry_sync"

    fun schedulePeriodic(context: Context) {
        try {
            val constraints = Constraints.Builder()
                .setRequiredNetworkType(NetworkType.CONNECTED)
                .build()
            val request = PeriodicWorkRequestBuilder<SmsSyncWorker>(15, TimeUnit.MINUTES)
                .setConstraints(constraints)
                .setBackoffCriteria(BackoffPolicy.EXPONENTIAL, 30, TimeUnit.SECONDS)
                .build()
            WorkManager.getInstance(context.applicationContext).enqueueUniquePeriodicWork(
                PERIODIC_WORK,
                ExistingPeriodicWorkPolicy.KEEP,
                request,
            )
        } catch (_: Throwable) {
        }
    }

    /** Called by FCM or after setup changes: try to run as soon as Android allows. */
    fun runNow(context: Context) {
        try {
            val constraints = Constraints.Builder()
                .setRequiredNetworkType(NetworkType.CONNECTED)
                .build()
            val request = OneTimeWorkRequestBuilder<SmsSyncWorker>()
                .setConstraints(constraints)
                .setExpedited(OutOfQuotaPolicy.RUN_AS_NON_EXPEDITED_WORK_REQUEST)
                .build()
            WorkManager.getInstance(context.applicationContext).enqueueUniqueWork(
                NOW_WORK,
                ExistingWorkPolicy.REPLACE,
                request,
            )
        } catch (_: Throwable) {
        }
    }

    /** Backoff retry for a message that failed temporarily (radio off, no service). */
    fun scheduleRetry(context: Context, delayMs: Long) {
        try {
            val constraints = Constraints.Builder()
                .setRequiredNetworkType(NetworkType.CONNECTED)
                .build()
            val request = OneTimeWorkRequestBuilder<SmsSyncWorker>()
                .setInitialDelay(delayMs.coerceAtLeast(5_000L), TimeUnit.MILLISECONDS)
                .setConstraints(constraints)
                .build()
            WorkManager.getInstance(context.applicationContext).enqueueUniqueWork(
                RETRY_WORK,
                ExistingWorkPolicy.REPLACE,
                request,
            )
        } catch (_: Throwable) {
        }
    }
}
