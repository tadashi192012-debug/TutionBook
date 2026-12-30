package app.tuitionbook.smscompanion.sms

import android.content.Context
import android.content.pm.PackageManager
import android.telephony.SubscriptionManager

data class SimOption(
    val subscriptionId: Int,
    val slotIndex: Int,
    val carrierName: String,
    val displayName: String,
) {
    fun label(): String {
        val name = when {
            displayName.isNotBlank() -> displayName
            carrierName.isNotBlank() -> carrierName
            else -> "SIM"
        }
        return "$name · SIM ${slotIndex + 1}"
    }
}

/** Lists the active SIM cards. Requires READ_PHONE_STATE at runtime. */
object SimManager {
    fun hasTelephony(context: Context): Boolean =
        context.packageManager.hasSystemFeature(PackageManager.FEATURE_TELEPHONY) ||
            context.packageManager.hasSystemFeature(PackageManager.FEATURE_TELEPHONY_SUBSCRIPTION) ||
            context.packageManager.hasSystemFeature(PackageManager.FEATURE_TELEPHONY_GSM)

    fun listSims(context: Context): List<SimOption> {
        if (!hasTelephony(context)) return emptyList()
        val manager = context.getSystemService(Context.TELEPHONY_SUBSCRIPTION_SERVICE) as? SubscriptionManager
            ?: return emptyList()
        return try {
            @Suppress("MissingPermission")
            val infos = manager.activeSubscriptionInfoList ?: emptyList()
            infos.map { info ->
                SimOption(
                    subscriptionId = info.subscriptionId,
                    slotIndex = info.simSlotIndex,
                    carrierName = info.carrierName?.toString() ?: "",
                    displayName = info.displayName?.toString() ?: "",
                )
            }.sortedBy { it.slotIndex }
        } catch (_: SecurityException) {
            emptyList()
        }
    }

    /** The saved SIM when still active, or the only SIM on a single-SIM phone. */
    fun activeSimFor(context: Context, savedSimId: Int): Int? {
        val sims = listSims(context)
        if (savedSimId >= 0 && sims.any { it.subscriptionId == savedSimId }) return savedSimId
        if (sims.size == 1) return sims.first().subscriptionId
        return null
    }
}
