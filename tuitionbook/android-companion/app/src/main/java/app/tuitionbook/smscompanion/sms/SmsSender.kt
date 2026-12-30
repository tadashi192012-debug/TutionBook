package app.tuitionbook.smscompanion.sms

import android.app.PendingIntent
import android.content.Context
import android.content.Intent
import android.os.Build
import android.telephony.SmsManager

sealed class StartResult {
    data class Accepted(val parts: Int) : StartResult()
    data class Failed(val reason: String, val retryable: Boolean) : StartResult()
}

/**
 * Sends multipart SMS through the selected SIM using SmsManager.
 * "Accepted" only means the phone accepted the request for handing to the
 * radio — it is NOT a delivery confirmation. Delivery comes from the operator's
 * delivery report in SmsStatusReceiver.
 */
object SmsSender {
    const val ACTION_SMS_SENT = "app.tuitionbook.smscompanion.SMS_SENT"
    const val ACTION_SMS_DELIVERED = "app.tuitionbook.smscompanion.SMS_DELIVERED"
    const val EXTRA_JOB_ID = "jobId"
    const val EXTRA_MESSAGE_ID = "messageId"
    const val EXTRA_PART_INDEX = "partIndex"
    const val EXTRA_PART_COUNT = "partCount"
    const val EXTRA_SUBSCRIPTION_ID = "subscriptionId"

    fun send(
        context: Context,
        jobId: String,
        messageId: String,
        destination: String,
        message: String,
        subscriptionId: Int,
    ): StartResult {
        val manager = try {
            managerFor(context, subscriptionId)
        } catch (t: Throwable) {
            return StartResult.Failed("This SIM is not available right now.", retryable = true)
        }

        val parts: ArrayList<String> = try {
            manager.divideMessage(message)
        } catch (t: Throwable) {
            return StartResult.Failed("Could not prepare the message text.", retryable = false)
        }
        if (parts.isEmpty()) return StartResult.Failed("Message is empty.", retryable = false)

        val sentIntents = ArrayList<PendingIntent>(parts.size)
        val deliveredIntents = ArrayList<PendingIntent>(parts.size)
        for (index in parts.indices) {
            sentIntents.add(
                pendingIntent(
                    context, ACTION_SMS_SENT, jobId, messageId, index, parts.size, subscriptionId, index,
                ),
            )
            deliveredIntents.add(
                pendingIntent(
                    context, ACTION_SMS_DELIVERED, jobId, messageId, index, parts.size, subscriptionId,
                    50_000 + index,
                ),
            )
        }

        return try {
            manager.sendMultipartTextMessage(destination, null, parts, sentIntents, deliveredIntents)
            StartResult.Accepted(parts.size)
        } catch (e: SecurityException) {
            StartResult.Failed("SMS permission is not granted on this phone.", retryable = false)
        } catch (e: IllegalArgumentException) {
            StartResult.Failed("The phone rejected the destination or message.", retryable = false)
        } catch (e: Exception) {
            StartResult.Failed(
                "The phone could not start the SMS: ${e.message ?: "unknown error"}.",
                retryable = true,
            )
        }
    }

    private fun pendingIntent(
        context: Context,
        action: String,
        jobId: String,
        messageId: String,
        partIndex: Int,
        partCount: Int,
        subscriptionId: Int,
        requestCodeOffset: Int,
    ): PendingIntent {
        val intent = Intent(context, SmsStatusReceiver::class.java).apply {
            this.action = action
            putExtra(EXTRA_JOB_ID, jobId)
            putExtra(EXTRA_MESSAGE_ID, messageId)
            putExtra(EXTRA_PART_INDEX, partIndex)
            putExtra(EXTRA_PART_COUNT, partCount)
            putExtra(EXTRA_SUBSCRIPTION_ID, subscriptionId)
        }
        // Android 12+ requires a mutable PendingIntent here so the telephony
        // stack can attach the sent result and delivery-report PDUs.
        val flags = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
            PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_MUTABLE
        } else {
            PendingIntent.FLAG_UPDATE_CURRENT
        }
        val requestCode = jobId.hashCode() * 31 + requestCodeOffset
        return PendingIntent.getBroadcast(context, requestCode, intent, flags)
    }

    @Suppress("DEPRECATION")
    private fun managerFor(context: Context, subscriptionId: Int): SmsManager {
        return if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
            val base = context.getSystemService(SmsManager::class.java) ?: SmsManager.getDefault()
            base.createForSubscriptionId(subscriptionId)
        } else {
            SmsManager.getSmsManagerForSubscriptionId(subscriptionId)
        }
    }
}
