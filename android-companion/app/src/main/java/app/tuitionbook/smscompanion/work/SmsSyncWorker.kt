package app.tuitionbook.smscompanion.work

import android.content.Context
import androidx.work.CoroutineWorker
import androidx.work.WorkerParameters
import app.tuitionbook.smscompanion.data.Prefs
import app.tuitionbook.smscompanion.sms.QueueListener
import app.tuitionbook.smscompanion.sms.SmsJobProcessor
import com.google.firebase.auth.FirebaseAuth

/**
 * Durable background pass: restart the queue listener if needed, recover stale
 * processing jobs, refresh device state and process every due pending job.
 * Works after device restart, app update and network loss.
 */
class SmsSyncWorker(appContext: Context, params: WorkerParameters) :
    CoroutineWorker(appContext, params) {

    override suspend fun doWork(): Result {
        return try {
            WorkScheduler.schedulePeriodic(applicationContext)
            val prefs = Prefs(applicationContext)
            val teacherId = prefs.teacherId
            val deviceId = prefs.deviceId
            if (teacherId == null || deviceId == null) return Result.success()
            if (FirebaseAuth.getInstance().currentUser == null) return Result.success()

            QueueListener.start(applicationContext, teacherId, deviceId)
            SmsJobProcessor.syncOnce(applicationContext)
            Result.success()
        } catch (_: Throwable) {
            // Never crash the process from background work; the periodic job
            // and the next FCM wake-up will try again.
            Result.success()
        }
    }
}
