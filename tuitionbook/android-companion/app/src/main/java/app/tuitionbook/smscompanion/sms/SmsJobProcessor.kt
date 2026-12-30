package app.tuitionbook.smscompanion.sms

import android.Manifest
import android.content.Context
import android.content.pm.PackageManager
import android.provider.Settings
import androidx.core.content.ContextCompat
import app.tuitionbook.smscompanion.data.DeviceStateRepository
import app.tuitionbook.smscompanion.data.JobMeta
import app.tuitionbook.smscompanion.data.JobReporter
import app.tuitionbook.smscompanion.data.Prefs
import app.tuitionbook.smscompanion.util.PhoneValidator
import com.google.firebase.database.DataSnapshot
import com.google.firebase.database.DatabaseError
import com.google.firebase.database.FirebaseDatabase
import com.google.firebase.database.MutableData
import com.google.firebase.database.Transaction
import kotlinx.coroutines.tasks.await
import kotlinx.coroutines.withTimeoutOrNull
import java.util.Collections

data class QueueItem(
    val jobId: String,
    val messageId: String,
    val teacherId: String,
    val deviceId: String,
    val phone: String,
    val message: String,
    val status: String,
    val nextAttemptAt: Long,
)

/**
 * Claims queued jobs through a Realtime Database transaction and sends them.
 * The claim (pending -> processing) makes concurrent workers and duplicate
 * FCM wake-ups safe: only one sender can win the transaction.
 */
object SmsJobProcessor {
    private val inFlight: MutableSet<String> = Collections.synchronizedSet(mutableSetOf())

    fun parseItem(snapshot: DataSnapshot): QueueItem? {
        val map = snapshot.value as? Map<*, *> ?: return null
        val jobId = map["jobId"] as? String ?: return null
        val messageId = map["messageId"] as? String ?: snapshot.key ?: return null
        return QueueItem(
            jobId = jobId,
            messageId = messageId,
            teacherId = map["teacherId"] as? String ?: "",
            deviceId = map["deviceId"] as? String ?: "",
            phone = map["phone"] as? String ?: "",
            message = map["message"] as? String ?: "",
            status = map["status"] as? String ?: "pending",
            nextAttemptAt = (map["nextAttemptAt"] as? Number)?.toLong() ?: 0L,
        )
    }

    suspend fun processQueue(
        context: Context,
        teacherId: String,
        deviceId: String,
        snapshot: DataSnapshot,
    ) {
        val prefs = Prefs(context)
        if (prefs.teacherId != teacherId || prefs.deviceId != deviceId) return
        val now = System.currentTimeMillis()
        for (child in snapshot.children) {
            val item = parseItem(child) ?: continue
            if (item.status != "pending") continue
            if (item.deviceId.isNotEmpty() && item.deviceId != deviceId) continue
            if (item.nextAttemptAt > now) continue
            processItem(context, prefs, item)
        }
    }

    suspend fun processItem(context: Context, prefs: Prefs, item: QueueItem) {
        if (!inFlight.add(item.jobId)) return
        try {
            if (prefs.isProcessed(item.messageId)) return
            val teacherId = prefs.teacherId ?: return
            val deviceId = prefs.deviceId ?: return
            if (item.teacherId.isNotEmpty() && item.teacherId != teacherId) return
            if (item.deviceId.isNotEmpty() && item.deviceId != deviceId) return
            if (item.nextAttemptAt > System.currentTimeMillis()) return

            val jobRef = FirebaseDatabase.getInstance().getReference("sms_jobs/${item.jobId}")
            var claimed = false
            var committedOk = false
            var retryCount = 0
            var maxRetries = 3

            val transactionResult = withTimeoutOrNull(20_000) {
                jobRef.runTransaction(
                    object : Transaction.Handler {
                        override fun doTransaction(current: MutableData): Transaction.Result {
                            val job = current.value as? Map<*, *> ?: return Transaction.abort()
                            if (job["status"] != "pending") return Transaction.abort()
                            if (job["teacherId"] != teacherId) return Transaction.abort()
                            val jobDevice = job["deviceId"] as? String
                            if (!jobDevice.isNullOrEmpty() && jobDevice != deviceId) {
                                return Transaction.abort()
                            }
                            retryCount = (job["retryCount"] as? Number)?.toInt() ?: 0
                            maxRetries = (job["maxRetries"] as? Number)?.toInt() ?: 3
                            if (retryCount >= maxRetries) return Transaction.abort()
                            val now = System.currentTimeMillis()
                            current.child("status").value = "processing"
                            current.child("processingAt").value = now
                            current.child("updatedAt").value = now
                            claimed = true
                            return Transaction.success(current)
                        }

                        override fun onComplete(
                            error: DatabaseError?,
                            committed: Boolean,
                            snapshot: DataSnapshot?,
                        ) {
                            committedOk = committed
                        }
                    },
                    false,
                ).await()
            }
            if (transactionResult == null || !committedOk || !claimed) return

            val now = System.currentTimeMillis()
            runCatching {
                FirebaseDatabase.getInstance()
                    .getReference("sms_logs/$teacherId/${item.messageId}")
                    .updateChildren(
                        mapOf(
                            "status" to "processing",
                            "updatedAt" to now,
                        ),
                    )
            }

            val meta = JobMeta(
                messageId = item.messageId,
                teacherId = teacherId,
                retryCount = retryCount,
                maxRetries = maxRetries,
            )
            prefs.putMeta(item.jobId, meta)

            // Local daily guard (the server limit is enforced again in createSmsJobs).
            if (prefs.dailyCount() >= prefs.dailyLimit) {
                JobReporter.failJob(
                    context, item.jobId,
                    "Daily sending limit reached on this phone (${prefs.dailyLimit} messages per day).",
                    retryable = false, metaOverride = meta,
                )
                return
            }

            val airplane = Settings.Global.getInt(
                context.contentResolver, Settings.Global.AIRPLANE_MODE_ON, 0,
            )
            if (airplane != 0) {
                JobReporter.failJob(
                    context, item.jobId,
                    "Airplane mode is on. The message will be tried again when the network returns.",
                    retryable = true, metaOverride = meta,
                )
                return
            }

            if (ContextCompat.checkSelfPermission(context, Manifest.permission.SEND_SMS) !=
                PackageManager.PERMISSION_GRANTED
            ) {
                JobReporter.failJob(
                    context, item.jobId,
                    "SMS permission is not granted on the companion phone.",
                    retryable = false, metaOverride = meta,
                )
                return
            }

            val destination = PhoneValidator.normalize(item.phone)
            if (destination == null) {
                JobReporter.failJob(
                    context, item.jobId,
                    "Invalid parent phone number: ${item.phone.take(30)}",
                    retryable = false, metaOverride = meta,
                )
                return
            }
            if (item.message.isBlank()) {
                JobReporter.failJob(
                    context, item.jobId, "Message text is empty.",
                    retryable = false, metaOverride = meta,
                )
                return
            }

            val subscriptionId = SimManager.activeSimFor(context, prefs.selectedSimId)
            if (subscriptionId == null) {
                JobReporter.failJob(
                    context, item.jobId,
                    "No sending SIM is selected on the companion phone, or the SIM is not active.",
                    retryable = false, metaOverride = meta,
                )
                return
            }

            val estimatedParts = PhoneValidator.smsPartCount(item.message).coerceAtLeast(1)
            prefs.initParts(item.jobId, estimatedParts)

            when (
                val result = SmsSender.send(
                    context = context,
                    jobId = item.jobId,
                    messageId = item.messageId,
                    destination = destination,
                    message = item.message,
                    subscriptionId = subscriptionId,
                )
            ) {
                is StartResult.Accepted -> {
                    if (result.parts != estimatedParts) {
                        prefs.initParts(item.jobId, result.parts)
                    }
                    prefs.incrementDaily()
                    // Status stays "processing" until the sent report arrives.
                }

                is StartResult.Failed -> {
                    JobReporter.failJob(
                        context, item.jobId, result.reason,
                        retryable = result.retryable, metaOverride = meta,
                    )
                }
            }
        } catch (_: Throwable) {
            // Network or transaction timeout: the job stays pending/processing
            // and the next sync or stale-job recovery handles it.
        } finally {
            inFlight.remove(item.jobId)
        }
    }

    /** One full pass: heartbeat, stale recovery, then queued jobs. */
    suspend fun syncOnce(context: Context) {
        val prefs = Prefs(context)
        val teacherId = prefs.teacherId ?: return
        val deviceId = prefs.deviceId ?: return
        try {
            recoverStaleJobs(context, prefs, teacherId, deviceId)
        } catch (_: Throwable) {
        }
        DeviceStateRepository.publish(context, synced = true)
        val snapshot = withTimeoutOrNull(20_000) {
            FirebaseDatabase.getInstance().getReference("sms_queue/$teacherId").get().await()
        } ?: return
        processQueue(context, teacherId, deviceId, snapshot)
    }

    /**
     * A job left in "processing" for more than 5 minutes means the process was
     * killed between claiming and the send report. Mark it sent if the local
     * store already recorded it; otherwise return it to the retry queue.
     */
    private suspend fun recoverStaleJobs(
        context: Context,
        prefs: Prefs,
        teacherId: String,
        deviceId: String,
    ) {
        val logsSnapshot = withTimeoutOrNull(20_000) {
            FirebaseDatabase.getInstance().getReference("sms_logs/$teacherId").get().await()
        } ?: return
        val logs = logsSnapshot.value as? Map<*, *> ?: return
        val now = System.currentTimeMillis()
        val cutoff = now - 5 * 60_000L

        for ((key, value) in logs) {
            val messageId = key as? String ?: continue
            val log = value as? Map<*, *> ?: continue
            if (log["status"] != "processing") continue
            if (log["deviceId"] != deviceId) continue
            val updated = (log["updatedAt"] as? Number)?.toLong() ?: 0L
            if (updated > cutoff) continue
            val jobId = log["jobId"] as? String ?: continue

            if (prefs.isProcessed(messageId)) {
                runCatching {
                    FirebaseDatabase.getInstance().getReference("sms_jobs/$jobId")
                        .updateChildren(
                            mapOf("status" to "sent", "sentAt" to updated, "updatedAt" to now),
                        )
                    FirebaseDatabase.getInstance().getReference("sms_logs/$teacherId/$messageId")
                        .updateChildren(
                            mapOf("status" to "sent", "sentAt" to updated, "updatedAt" to now),
                        )
                }
                prefs.clearParts(jobId)
                continue
            }

            val jobSnapshot = withTimeoutOrNull(10_000) {
                FirebaseDatabase.getInstance().getReference("sms_jobs/$jobId").get().await()
            } ?: continue
            val job = jobSnapshot.value as? Map<*, *> ?: continue
            if (job["status"] != "processing") continue
            val retry = (job["retryCount"] as? Number)?.toInt() ?: 0
            val max = (job["maxRetries"] as? Number)?.toInt() ?: 3
            JobReporter.failJob(
                app = context,
                jobId = jobId,
                reason = "The phone stopped while sending this message. It will be tried again.",
                retryable = true,
                metaOverride = JobMeta(messageId, teacherId, retry, max),
            )
        }
    }
}
