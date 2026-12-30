package app.tuitionbook.smscompanion.data

import android.content.Context
import java.time.LocalDate
import java.time.ZoneId

data class JobMeta(
    val messageId: String,
    val teacherId: String,
    val retryCount: Int,
    val maxRetries: Int,
)

/**
 * Small local store: pairing ids, chosen SIM, daily counter, processed message
 * ids and per-part SMS result tracking. Nothing here is a credential: the
 * Firebase session token is kept by the Firebase SDK.
 */
class Prefs(context: Context) {
    private val sp = context.applicationContext.getSharedPreferences("sms_companion", Context.MODE_PRIVATE)

    var teacherId: String?
        get() = sp.getString("teacherId", null)
        set(value) {
            sp.edit().putString("teacherId", value).apply()
        }

    var deviceId: String?
        get() = sp.getString("deviceId", null)
        set(value) {
            sp.edit().putString("deviceId", value).apply()
        }

    /** Subscription id of the sending SIM, or -1 when not chosen yet. */
    var selectedSimId: Int
        get() = sp.getInt("selectedSimId", -1)
        set(value) {
            sp.edit().putInt("selectedSimId", value).apply()
        }

    var dailyLimit: Int
        get() = sp.getInt("dailyLimit", 50).coerceIn(1, 1000)
        set(value) {
            sp.edit().putInt("dailyLimit", value.coerceIn(1, 1000)).apply()
        }

    var fcmToken: String?
        get() = sp.getString("fcmToken", null)
        set(value) {
            sp.edit().putString("fcmToken", value).apply()
        }

    var askedSms: Boolean
        get() = sp.getBoolean("askedSms", false)
        set(value) {
            sp.edit().putBoolean("askedSms", value).apply()
        }

    var askedPhone: Boolean
        get() = sp.getBoolean("askedPhone", false)
        set(value) {
            sp.edit().putBoolean("askedPhone", value).apply()
        }

    var askedNotifications: Boolean
        get() = sp.getBoolean("askedNotifications", false)
        set(value) {
            sp.edit().putBoolean("askedNotifications", value).apply()
        }

    fun clearSession() {
        sp.edit()
            .remove("teacherId")
            .remove("deviceId")
            .remove("selectedSimId")
            .apply()
    }

    /* ----------------------------- daily limit ---------------------------- */

    fun todayKey(): String = LocalDate.now(ZoneId.of("Asia/Dhaka")).toString()

    fun dailyCount(): Int {
        if (sp.getString("dailyDate", "") != todayKey()) return 0
        return sp.getInt("dailySent", 0)
    }

    fun incrementDaily(): Int {
        val today = todayKey()
        val current = if (sp.getString("dailyDate", "") == today) sp.getInt("dailySent", 0) else 0
        val next = current + 1
        sp.edit().putString("dailyDate", today).putInt("dailySent", next).apply()
        return next
    }

    /* --------------------------- processed ids ---------------------------- */

    fun isProcessed(messageId: String): Boolean =
        sp.getStringSet("processedIds", emptySet())?.contains(messageId) ?: false

    fun markProcessed(messageId: String) {
        val set = (sp.getStringSet("processedIds", emptySet()) ?: emptySet()).toMutableSet()
        set.add(messageId)
        // Keep the set bounded; old ids are far beyond the 24h duplicate window.
        val keep = if (set.size > 1200) set.toList().takeLast(800).toSet() else set
        sp.edit().putStringSet("processedIds", keep).apply()
    }

    fun unmarkProcessed(messageId: String) {
        val set = (sp.getStringSet("processedIds", emptySet()) ?: emptySet()).toMutableSet()
        if (set.remove(messageId)) {
            sp.edit().putStringSet("processedIds", set).apply()
        }
    }

    /* ------------------------- per-job send tracking ---------------------- */

    fun putMeta(jobId: String, meta: JobMeta) {
        sp.edit()
            .putString(
                "meta_$jobId",
                "${meta.messageId}|${meta.teacherId}|${meta.retryCount}|${meta.maxRetries}",
            )
            .apply()
    }

    fun getMeta(jobId: String): JobMeta? {
        val raw = sp.getString("meta_$jobId", null) ?: return null
        val parts = raw.split("|")
        if (parts.size < 4) return null
        return JobMeta(
            messageId = parts[0],
            teacherId = parts[1],
            retryCount = parts[2].toIntOrNull() ?: 0,
            maxRetries = parts[3].toIntOrNull() ?: 3,
        )
    }

    @Synchronized
    fun initParts(jobId: String, totalParts: Int) {
        sp.edit()
            .putInt("job_${jobId}_total", totalParts)
            .remove("job_${jobId}_sent")
            .remove("job_${jobId}_delivered")
            .apply()
    }

    /**
     * Records the result of one SMS part for "sent" or "delivered".
     * Returns (allOk, receivedCount) once every part reported, otherwise null.
     * Code 0 means success; any other value is a failure code.
     */
    @Synchronized
    fun recordPart(jobId: String, kind: String, index: Int, code: Int): Pair<Boolean, Int>? {
        val total = sp.getInt("job_${jobId}_total", 0)
        if (total <= 0) return null
        val key = "job_${jobId}_$kind"
        val list = (sp.getString(key, "") ?: "")
            .split(";")
            .filter { it.isNotBlank() }
            .toMutableList()
        list.removeAll { it.substringBefore(":").toIntOrNull() == index }
        list.add("$index:$code")
        sp.edit().putString(key, list.joinToString(";")).apply()
        if (list.size >= total) {
            val allOk = list.all { it.substringAfter(":").toIntOrNull() == 0 }
            return Pair(allOk, list.size)
        }
        return null
    }

    fun clearParts(jobId: String) {
        sp.edit()
            .remove("job_${jobId}_total")
            .remove("job_${jobId}_sent")
            .remove("job_${jobId}_delivered")
            .remove("meta_$jobId")
            .apply()
    }
}
