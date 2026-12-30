package app.tuitionbook.smscompanion.work

import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import app.tuitionbook.smscompanion.data.Prefs
import app.tuitionbook.smscompanion.sms.QueueListener

/** Resumes eligible jobs after the phone restarts or the app is updated. */
class BootReceiver : BroadcastReceiver() {
    override fun onReceive(context: Context, intent: Intent) {
        val action = intent.action
        if (action != Intent.ACTION_BOOT_COMPLETED && action != Intent.ACTION_MY_PACKAGE_REPLACED) return
        val app = context.applicationContext
        WorkScheduler.schedulePeriodic(app)
        val prefs = Prefs(app)
        val teacherId = prefs.teacherId
        val deviceId = prefs.deviceId
        if (teacherId != null && deviceId != null) {
            QueueListener.start(app, teacherId, deviceId)
            WorkScheduler.runNow(app)
        }
    }
}
