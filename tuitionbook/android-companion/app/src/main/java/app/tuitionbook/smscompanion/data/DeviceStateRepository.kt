package app.tuitionbook.smscompanion.data

import android.content.Context
import android.os.Build
import android.os.PowerManager
import app.tuitionbook.smscompanion.BuildConfig
import app.tuitionbook.smscompanion.sms.SetupState
import com.google.firebase.database.FirebaseDatabase
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.Job
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.delay
import kotlinx.coroutines.isActive
import kotlinx.coroutines.launch

/**
 * Publishes the companion's real state to /teachers/{teacherId}/devices/{deviceId}.
 * The PWA reads this record to show setup state, selected SIM and last sync.
 */
object DeviceStateRepository {
    private val scope = CoroutineScope(SupervisorJob() + Dispatchers.IO)
    private var heartbeatJob: Job? = null

    fun publish(context: Context, synced: Boolean = false) {
        val prefs = Prefs(context)
        val teacherId = prefs.teacherId ?: return
        val deviceId = prefs.deviceId ?: return
        val info = SetupState.compute(context, prefs)
        val now = System.currentTimeMillis()

        @Suppress("DEPRECATION")
        val power = context.getSystemService(Context.POWER_SERVICE) as? PowerManager
        val batteryIgnored = power?.isIgnoringBatteryOptimizations(context.packageName) ?: false

        val updates = mutableMapOf<String, Any>(
            "teacherId" to teacherId,
            "deviceId" to deviceId,
            "name" to "${Build.MANUFACTURER} ${Build.MODEL}".trim(),
            "androidVersion" to Build.VERSION.RELEASE,
            "appVersion" to BuildConfig.VERSION_NAME,
            "lastSeen" to now,
            "status" to info.status,
            "permissions" to mapOf(
                "sendSms" to info.sendSms,
                "readPhoneState" to info.readPhoneState,
                "notifications" to info.notifications,
            ),
            "dailySent" to prefs.dailyCount(),
            "dailyDate" to prefs.todayKey(),
            "batteryOptimizationIgnored" to batteryIgnored,
        )
        if (synced) updates["lastSync"] = now
        prefs.fcmToken?.let { if (it.isNotBlank()) updates["fcmToken"] = it }
        if (info.selectedSimId != null) {
            updates["selectedSimId"] = info.selectedSimId
        }
        if (info.sims.isNotEmpty()) {
            val simMap = mutableMapOf<String, Any>()
            for (sim in info.sims) {
                simMap[sim.subscriptionId.toString()] = mapOf(
                    "subscriptionId" to sim.subscriptionId,
                    "slotIndex" to sim.slotIndex,
                    "carrierName" to sim.carrierName,
                    "displayName" to sim.displayName,
                )
            }
            updates["sims"] = simMap
        }

        try {
            FirebaseDatabase.getInstance()
                .getReference("teachers/$teacherId/devices/$deviceId")
                .updateChildren(updates)
        } catch (_: Throwable) {
            // Firebase not initialised (missing google-services.json) — the UI reports it.
        }
    }

    /** Keeps lastSeen fresh while the process is alive, so the PWA sees Connected. */
    fun startHeartbeat(context: Context) {
        if (heartbeatJob?.isActive == true) return
        val app = context.applicationContext
        heartbeatJob = scope.launch {
            while (isActive) {
                try {
                    if (Prefs(app).teacherId != null) publish(app, synced = false)
                } catch (_: Throwable) {
                }
                delay(45_000)
            }
        }
    }
}
