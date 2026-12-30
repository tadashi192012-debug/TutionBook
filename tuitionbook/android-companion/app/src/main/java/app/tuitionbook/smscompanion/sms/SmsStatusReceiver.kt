package app.tuitionbook.smscompanion.sms

import android.app.Activity
import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import android.telephony.SmsManager
import app.tuitionbook.smscompanion.data.JobReporter
import app.tuitionbook.smscompanion.data.Prefs
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.launch

/**
 * Receives the per-part "sent" and "delivered" reports that SmsManager sends
 * back to this app. Results are aggregated per job across all parts.
 */
class SmsStatusReceiver : BroadcastReceiver() {
    override fun onReceive(context: Context, intent: Intent) {
        val jobId = intent.getStringExtra(SmsSender.EXTRA_JOB_ID) ?: return
        val messageId = intent.getStringExtra(SmsSender.EXTRA_MESSAGE_ID) ?: return
        val partIndex = intent.getIntExtra(SmsSender.EXTRA_PART_INDEX, 0)
        val pendingResult = goAsync()
        val app = context.applicationContext
        val action = intent.action
        val broadcastResultCode = resultCode
        val errorCode = intent.getIntExtra("errorCode", 0)
        val messages = try {
            @Suppress("DEPRECATION")
            Telephony.Sms.Intents.getMessagesFromIntent(intent)
        } catch (_: Throwable) {
            null
        }
        val deliveryStatus = messages?.firstOrNull()?.status
        val deliveryReceived = !messages.isNullOrEmpty()

        CoroutineScope(Dispatchers.IO).launch {
            try {
                val prefs = Prefs(app)
                when (action) {
                    SmsSender.ACTION_SMS_SENT -> {
                        val ok = broadcastResultCode == Activity.RESULT_OK
                        val code = when {
                            ok -> 0
                            errorCode > 0 -> errorCode
                            broadcastResultCode > 0 -> broadcastResultCode
                            else -> SmsManager.RESULT_ERROR_GENERIC_FAILURE
                        }
                        val complete = prefs.recordPart(jobId, "sent", partIndex, code)
                        if (complete != null) {
                            if (complete.first) {
                                // Sent reports OK: the network accepted every part.
                                // This is "Sent", not "Delivered".
                                val meta = prefs.getMeta(jobId)
                                val finalMessageId = meta?.messageId ?: messageId
                                JobReporter.markSent(app, jobId, finalMessageId)
                            } else {
                                val failure = describeSentFailure(code)
                                JobReporter.failJob(app, jobId, failure.first, failure.second)
                            }
                        }
                    }

                    SmsSender.ACTION_SMS_DELIVERED -> {
                        // No usable report means we keep "Sent"; never guess "Delivered".
                        if (!deliveryReceived || deliveryStatus == null) return@launch
                        val ok = deliveryStatus == 0
                        val code = if (ok) 0 else if (deliveryStatus > 0) deliveryStatus else 1
                        val complete = prefs.recordPart(jobId, "delivered", partIndex, code)
                        if (complete != null) {
                            if (complete.first) {
                                JobReporter.markDelivered(app, jobId, messageId)
                            } else {
                                JobReporter.markDeliveryFailed(
                                    app,
                                    jobId,
                                    "Delivery report: the operator did not deliver this message (code $code).",
                                )
                            }
                        }
                    }
                }
            } catch (_: Throwable) {
                // A failed report write must never crash the receiver; the job
                // stays in its last known state and can be retried.
            } finally {
                pendingResult.finish()
            }
        }
    }

    /** Maps SmsManager sent result codes to a readable reason and retry policy. */
    private fun describeSentFailure(code: Int): Pair<String, Boolean> {
        return when (code) {
            SmsManager.RESULT_ERROR_RADIO_OFF ->
                "Phone radio is off (airplane mode or no signal)." to true

            SmsManager.RESULT_ERROR_NO_SERVICE ->
                "No mobile network service. Check the SIM signal." to true

            SmsManager.RESULT_ERROR_NULL_PDU ->
                "The message could not be encoded for SMS." to false

            SmsManager.RESULT_ERROR_LIMIT_EXCEEDED ->
                "The SIM or phone refused the message: SMS sending limit reached." to false

            6 ->
                "Fixed dialing numbers (FDN) on this SIM blocks SMS." to false

            SmsManager.RESULT_ERROR_GENERIC_FAILURE ->
                "The mobile operator rejected the message (code $code). Check the SIM balance, SMS package or network." to true

            else ->
                "SMS was not sent (result code $code). Check the SIM balance, SMS package or network." to true
        }
    }
}
