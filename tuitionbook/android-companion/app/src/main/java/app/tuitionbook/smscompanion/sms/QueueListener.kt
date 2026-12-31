package app.tuitionbook.smscompanion.sms

import android.content.Context
import com.google.firebase.database.DataSnapshot
import com.google.firebase.database.DatabaseError
import com.google.firebase.database.FirebaseDatabase
import com.google.firebase.database.ValueEventListener
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.launch

/**
 * Keeps a Realtime Database listener on the teacher's queue while the process
 * is alive. RTDB disk persistence keeps pending jobs across network loss and
 * re-delivers them when the connection returns.
 */
object QueueListener {
    private val scope = CoroutineScope(SupervisorJob() + Dispatchers.IO)
    private var startedFor: String? = null
    private var listenerRef: com.google.firebase.database.Query? = null
    private var listener: ValueEventListener? = null

    @Synchronized
    fun start(context: Context, teacherId: String, deviceId: String) {
        val key = "$teacherId|$deviceId"
        if (startedFor == key) return
        stop()
        val app = context.applicationContext
        try {
            val ref = FirebaseDatabase.getInstance().getReference("sms_queue/$teacherId")
            ref.keepSynced(true)
            val valueListener = object : ValueEventListener {
                override fun onDataChange(snapshot: DataSnapshot) {
                    scope.launch {
                        try {
                            SmsJobProcessor.processQueue(app, teacherId, deviceId, snapshot)
                        } catch (_: Throwable) {
                        }
                    }
                }

                override fun onCancelled(error: DatabaseError) {
                    // Rules or network problem; WorkManager retries later.
                }
            }
            ref.addValueEventListener(valueListener)
            listenerRef = ref
            listener = valueListener
            startedFor = key
        } catch (_: Throwable) {
            startedFor = null
        }
    }

    @Synchronized
    fun stop() {
        try {
            val ref = listenerRef
            val valueListener = listener
            if (ref != null && valueListener != null) ref.removeEventListener(valueListener)
        } catch (_: Throwable) {
        }
        listenerRef = null
        listener = null
        startedFor = null
    }
}
