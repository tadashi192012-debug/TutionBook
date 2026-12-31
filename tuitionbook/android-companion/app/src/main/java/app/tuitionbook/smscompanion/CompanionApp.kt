package app.tuitionbook.smscompanion

import android.app.Application
import android.app.NotificationChannel
import android.app.NotificationManager
import android.os.Build
import app.tuitionbook.smscompanion.data.DeviceStateRepository
import app.tuitionbook.smscompanion.data.Prefs
import app.tuitionbook.smscompanion.sms.QueueListener
import app.tuitionbook.smscompanion.work.WorkScheduler
import com.google.firebase.FirebaseApp
import com.google.firebase.auth.FirebaseAuth
import com.google.firebase.database.FirebaseDatabase

class CompanionApp : Application() {
    override fun onCreate() {
        super.onCreate()
        createChannel()

        try {
            if (FirebaseApp.getApps(this).isNotEmpty()) {
                FirebaseDatabase.getInstance().setPersistenceEnabled(true)
            }
        } catch (_: Throwable) {
            // Persistence may already be enabled or Firebase may be unconfigured.
        }

        WorkScheduler.schedulePeriodic(this)

        val prefs = Prefs(this)
        val teacherId = prefs.teacherId
        val deviceId = prefs.deviceId
        if (teacherId != null && deviceId != null) {
            DeviceStateRepository.startHeartbeat(this)
            if (FirebaseApp.getApps(this).isNotEmpty() && FirebaseAuth.getInstance().currentUser != null) {
                QueueListener.start(this, teacherId, deviceId)
                WorkScheduler.runNow(this)
            }
        }
    }

    private fun createChannel() {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            val manager = getSystemService(NotificationManager::class.java) ?: return
            val channel = NotificationChannel(
                "sms_companion_status",
                "SMS companion status",
                NotificationManager.IMPORTANCE_LOW,
            ).apply {
                description = "Optional status notes from the TuitionBook SMS companion."
            }
            manager.createNotificationChannel(channel)
        }
    }
}
