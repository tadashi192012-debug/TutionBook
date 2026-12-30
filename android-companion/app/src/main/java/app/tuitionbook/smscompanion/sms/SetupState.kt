package app.tuitionbook.smscompanion.sms

import android.Manifest
import android.content.Context
import android.content.pm.PackageManager
import android.os.Build
import androidx.core.content.ContextCompat
import app.tuitionbook.smscompanion.data.Prefs

data class SetupInfo(
    val status: String,
    val sendSms: String,
    val readPhoneState: String,
    val notifications: String,
    val sims: List<SimOption>,
    val selectedSimId: Int?,
    val unsupportedReason: String?,
)

/**
 * Derives the setup state that the PWA reads from the device record:
 * connecting / ready / permission_denied / unsupported.
 */
object SetupState {
    private fun state(context: Context, permission: String, asked: Boolean): String {
        val granted = ContextCompat.checkSelfPermission(context, permission) == PackageManager.PERMISSION_GRANTED
        return when {
            granted -> "granted"
            asked -> "denied"
            else -> "not_requested"
        }
    }

    fun compute(context: Context, prefs: Prefs): SetupInfo {
        val sendSms = state(context, Manifest.permission.SEND_SMS, prefs.askedSms)
        val readPhone = state(context, Manifest.permission.READ_PHONE_STATE, prefs.askedPhone)
        val notifications = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
            state(context, Manifest.permission.POST_NOTIFICATIONS, prefs.askedNotifications)
        } else {
            "granted"
        }

        val hasTelephony = SimManager.hasTelephony(context)
        val sims = if (readPhone == "granted" && hasTelephony) SimManager.listSims(context) else emptyList()
        val saved = prefs.selectedSimId
        val selected = when {
            saved >= 0 && sims.any { it.subscriptionId == saved } -> saved
            sims.size == 1 -> sims.first().subscriptionId
            else -> null
        }

        var unsupportedReason: String? = null
        if (!hasTelephony) {
            unsupportedReason = "This device has no telephony hardware."
        } else if (readPhone == "granted" && sims.isEmpty()) {
            unsupportedReason = "No active SIM card was found."
        }

        val status = when {
            unsupportedReason != null -> "unsupported"
            sendSms == "denied" || readPhone == "denied" -> "permission_denied"
            sendSms == "granted" && readPhone == "granted" && selected != null -> "ready"
            else -> "connecting"
        }

        return SetupInfo(
            status = status,
            sendSms = sendSms,
            readPhoneState = readPhone,
            notifications = notifications,
            sims = sims,
            selectedSimId = selected,
            unsupportedReason = unsupportedReason,
        )
    }
}
