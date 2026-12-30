package app.tuitionbook.smscompanion.fcm

import app.tuitionbook.smscompanion.data.DeviceStateRepository
import app.tuitionbook.smscompanion.data.Prefs
import app.tuitionbook.smscompanion.work.WorkScheduler
import com.google.firebase.messaging.FirebaseMessagingService
import com.google.firebase.messaging.RemoteMessage

/**
 * High-priority data messages wake the companion to drain the queue.
 * Nothing is shown to the teacher; the companion stays invisible in normal use.
 */
class CompanionMessagingService : FirebaseMessagingService() {
    override fun onNewToken(token: String) {
        val prefs = Prefs(this)
        prefs.fcmToken = token
        if (prefs.teacherId != null) {
            DeviceStateRepository.publish(this)
        }
    }

    override fun onMessageReceived(message: RemoteMessage) {
        if (message.data["type"] == "SMS_JOB") {
            WorkScheduler.runNow(applicationContext)
        }
    }
}
