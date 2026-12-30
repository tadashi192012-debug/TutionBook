package app.tuitionbook.smscompanion.util

/** Bangladesh mobile number validation and SMS part estimation. */
object PhoneValidator {
    /**
     * Returns an E.164 number (+8801XXXXXXXXX) or null when the number is not a
     * valid Bangladesh mobile number. The server uses the same rule.
     */
    fun normalize(input: String?): String? {
        if (input.isNullOrBlank()) return null
        val digits = input.replace(Regex("[^0-9]"), "")
        if (digits.isEmpty()) return null
        val local = when {
            digits.startsWith("880") -> digits.drop(3)
            digits.startsWith("0") -> digits.drop(1)
            digits.length == 10 -> digits
            else -> return null
        }
        if (!Regex("^1[3-9][0-9]{8}$").matches(local)) return null
        return "+880$local"
    }

    /** Mirrors SmsManager.divideMessage (70 chars for Unicode, 153 for GSM-7). */
    fun smsPartCount(message: String): Int {
        if (message.isEmpty()) return 0
        val unicode = Regex("[^\\u0000-\\u007F\\u00A0-\\u00A4\\u00A8\\u00AB\\u00AE\\u00B0\\u00B4\\u00B9\\u00BC-\\u00BF\\u20AC\\u20AF]")
            .containsMatchIn(message)
        val limit = if (unicode) 70 else 153
        return maxOf(1, (message.length + limit - 1) / limit)
    }
}
