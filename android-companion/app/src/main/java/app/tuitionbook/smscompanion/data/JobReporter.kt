package app.tuitionbook.smscompanion.data

import android.content.Context
import app.tuitionbook.smscompanion.work.WorkScheduler
import com.google.firebase.database.FirebaseDatabase

/**
 * Writes the real SMS status back to Realtime Database. Status values:
 * pending -> processing -> sent -> delivered, or failed.
 * A message is never marked delivered here; only a delivery report does that.
 */
object JobReporter {
    private fun jobRef(jobId: String) = FirebaseDatabase.getInstance().getReference("sms_jobs/$jobId")

    private fun logRef(teacherId: String, messageId: String) =
        FirebaseDatabase.getInstance().getReference("sms_logs/$teacherId/$messageId")

    private fun queueRef(teacherId: String, messageId: String, child: String) =
        FirebaseDatabase.getInstance().getReference("sms_queue/$teacherId/$messageId/$child")

    /** The phone handed every part to the network (sent reports OK). */
    fun markSent(app: Context, jobId: String, messageId: String) {
        val prefs = Prefs(app)
        val meta = prefs.getMeta(jobId) ?: return
        val now = System.currentTimeMillis()
        prefs.markProcessed(messageId)
        runCatching {
            jobRef(jobId).updateChildren(
                mapOf(
                    "status" to "sent",
                    "sentAt" to now,
                    "updatedAt" to now,
                ),
            )
            logRef(meta.teacherId, messageId).updateChildren(
                mapOf(
                    "status" to "sent",
                    "sentAt" to now,
                    "updatedAt" to now,
                ),
            )
        }
    }

    /** A delivery report arrived for every part and all parts were delivered. */
    fun markDelivered(app: Context, jobId: String, messageId: String) {
        val prefs = Prefs(app)
        val meta = prefs.getMeta(jobId) ?: return
        val now = System.currentTimeMillis()
        runCatching {
            jobRef(jobId).updateChildren(
                mapOf(
                    "status" to "delivered",
                    "deliveredAt" to now,
                    "updatedAt" to now,
                ),
            )
            logRef(meta.teacherId, messageId).updateChildren(
                mapOf(
                    "status" to "delivered",
                    "deliveredAt" to now,
                    "updatedAt" to now,
                ),
            )
        }
        prefs.clearParts(jobId)
    }

    /** A delivery report came back as not-delivered. */
    fun markDeliveryFailed(app: Context, jobId: String, reason: String) {
        val prefs = Prefs(app)
        val meta = prefs.getMeta(jobId) ?: return
        val now = System.currentTimeMillis()
        val cleanReason = reason.take(480)
        prefs.unmarkProcessed(meta.messageId)
        runCatching {
            jobRef(jobId).updateChildren(
                mapOf(
                    "status" to "failed",
                    "error" to cleanReason,
                    "updatedAt" to now,
                ),
            )
            logRef(meta.teacherId, meta.messageId).updateChildren(
                mapOf(
                    "status" to "failed",
                    "error" to cleanReason,
                    "updatedAt" to now,
                ),
            )
        }
        prefs.clearParts(jobId)
    }

    /**
     * The send failed. Retryable failures go back to pending with a growing
     * delay until maxRetries is reached; after that the job is failed and the
     * teacher can retry it manually from TuitionBook (limited to 2 times).
     */
    fun failJob(
        app: Context,
        jobId: String,
        reason: String,
        retryable: Boolean,
        metaOverride: JobMeta? = null,
    ) {
        val prefs = Prefs(app)
        val meta = metaOverride ?: prefs.getMeta(jobId) ?: return
        val now = System.currentTimeMillis()
        prefs.unmarkProcessed(meta.messageId)

        val nextRetry = meta.retryCount + 1
        val willRetry = retryable && nextRetry < meta.maxRetries
        val status = if (willRetry) "pending" else "failed"
        val delay = 30_000L * (1L shl nextRetry.coerceIn(0, 4))
        val nextAttemptAt = if (willRetry) now + delay else 0L
        val cleanReason = reason.take(480)

        val jobUpdates = mutableMapOf<String, Any>(
            "status" to status,
            "retryCount" to nextRetry,
            "error" to cleanReason,
            "updatedAt" to now,
        )
        if (willRetry) jobUpdates["nextAttemptAt"] = nextAttemptAt

        runCatching {
            jobRef(jobId).updateChildren(jobUpdates)
            logRef(meta.teacherId, meta.messageId).updateChildren(
                mapOf(
                    "status" to status,
                    "retryCount" to nextRetry,
                    "error" to cleanReason,
                    "updatedAt" to now,
                ),
            )
            if (willRetry) {
                queueRef(meta.teacherId, meta.messageId, "status").setValue("pending")
            }
        }
        prefs.clearParts(jobId)
        if (willRetry) {
            // Ask WorkManager to come back when the backoff expires, even if
            // the app process is killed in between.
            try {
                WorkScheduler.scheduleRetry(app, delay)
            } catch (_: Throwable) {
            }
        }
    }
}
