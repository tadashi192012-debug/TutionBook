package app.tuitionbook.smscompanion

import android.Manifest
import android.content.Intent
import android.net.Uri
import android.os.Build
import android.os.Bundle
import android.provider.Settings
import android.view.View
import android.widget.Button
import android.widget.EditText
import android.widget.LinearLayout
import android.widget.RadioButton
import android.widget.RadioGroup
import android.widget.TextView
import androidx.activity.result.contract.ActivityResultContracts
import androidx.appcompat.app.AppCompatActivity
import androidx.core.content.ContextCompat
import app.tuitionbook.smscompanion.data.DeviceStateRepository
import app.tuitionbook.smscompanion.data.Prefs
import app.tuitionbook.smscompanion.sms.QueueListener
import app.tuitionbook.smscompanion.sms.SetupInfo
import app.tuitionbook.smscompanion.sms.SetupState
import app.tuitionbook.smscompanion.work.WorkScheduler
import com.google.firebase.FirebaseApp
import com.google.firebase.auth.FirebaseAuth
import com.google.firebase.functions.FirebaseFunctions
import com.google.firebase.messaging.FirebaseMessaging
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.cancel
import kotlinx.coroutines.launch
import kotlinx.coroutines.tasks.await

/**
 * The only screen of the companion: one-time pairing, permissions, SIM choice.
 * After setup the teacher returns to TuitionBook and never needs this screen
 * again. There is no dashboard and no student data here.
 */
class MainActivity : AppCompatActivity() {
    private lateinit var prefs: Prefs
    private val scope = CoroutineScope(SupervisorJob() + Dispatchers.Main)

    private lateinit var pairingPanel: LinearLayout
    private lateinit var setupPanel: LinearLayout
    private lateinit var codeInput: EditText
    private lateinit var connectButton: Button
    private lateinit var pairingStatus: TextView
    private lateinit var permissionStatus: TextView
    private lateinit var grantSmsButton: Button
    private lateinit var grantPhoneButton: Button
    private lateinit var grantNotificationsButton: Button
    private lateinit var simStatus: TextView
    private lateinit var simGroup: RadioGroup
    private lateinit var saveSimButton: Button
    private lateinit var connectionStatus: TextView
    private lateinit var statusDetail: TextView
    private lateinit var batteryButton: Button
    private lateinit var returnButton: Button

    private var firebaseReady = false
    private var busy = false

    private val requestSms = registerForActivityResult(ActivityResultContracts.RequestPermission()) {
        refreshUi()
    }
    private val requestPhone = registerForActivityResult(ActivityResultContracts.RequestPermission()) {
        refreshUi()
    }
    private val requestNotifications = registerForActivityResult(ActivityResultContracts.RequestPermission()) {
        refreshUi()
    }

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        setContentView(R.layout.activity_main)
        prefs = Prefs(this)

        pairingPanel = findViewById(R.id.pairingPanel)
        setupPanel = findViewById(R.id.setupPanel)
        codeInput = findViewById(R.id.codeInput)
        connectButton = findViewById(R.id.connectButton)
        pairingStatus = findViewById(R.id.pairingStatus)
        permissionStatus = findViewById(R.id.permissionStatus)
        grantSmsButton = findViewById(R.id.grantSmsButton)
        grantPhoneButton = findViewById(R.id.grantPhoneButton)
        grantNotificationsButton = findViewById(R.id.grantNotificationsButton)
        simStatus = findViewById(R.id.simStatus)
        simGroup = findViewById(R.id.simGroup)
        saveSimButton = findViewById(R.id.saveSimButton)
        connectionStatus = findViewById(R.id.connectionStatus)
        statusDetail = findViewById(R.id.statusDetail)
        batteryButton = findViewById(R.id.batteryButton)
        returnButton = findViewById(R.id.returnButton)

        firebaseReady = try {
            FirebaseApp.getApps(this).isNotEmpty()
        } catch (_: Throwable) {
            false
        }

        connectButton.setOnClickListener { connectDevice() }
        grantSmsButton.setOnClickListener { grantPermission(Manifest.permission.SEND_SMS, "sms") }
        grantPhoneButton.setOnClickListener { grantPermission(Manifest.permission.READ_PHONE_STATE, "phone") }
        grantNotificationsButton.setOnClickListener { grantPermission(Manifest.permission.POST_NOTIFICATIONS, "notifications") }
        saveSimButton.setOnClickListener { saveSelectedSim() }
        batteryButton.setOnClickListener { openBatterySettings() }
        returnButton.setOnClickListener { moveTaskToBack(true) }

        if (firebaseReady) {
            fetchFcmToken()
        } else {
            connectButton.isEnabled = false
            pairingStatus.text = "Firebase is not configured. Add app/google-services.json from the Firebase project (tutu-2a34b) and rebuild the app."
        }

        if (isPaired()) {
            showSetup()
        } else {
            showPairing()
        }
    }

    override fun onResume() {
        super.onResume()
        if (isPaired() && firebaseReady) {
            DeviceStateRepository.publish(this)
            refreshUi()
        }
    }

    override fun onDestroy() {
        super.onDestroy()
        scope.cancel()
    }

    private fun isPaired(): Boolean {
        if (prefs.teacherId == null || prefs.deviceId == null) return false
        if (!firebaseReady) return false
        return try {
            FirebaseAuth.getInstance().currentUser != null
        } catch (_: Throwable) {
            false
        }
    }

    private fun showPairing() {
        pairingPanel.visibility = View.VISIBLE
        setupPanel.visibility = View.GONE
    }

    private fun showSetup() {
        pairingPanel.visibility = View.GONE
        setupPanel.visibility = View.VISIBLE
        refreshUi()
    }

    private fun fetchFcmToken() {
        try {
            FirebaseMessaging.getInstance().token.addOnSuccessListener { token ->
                if (!token.isNullOrBlank()) {
                    prefs.fcmToken = token
                    if (prefs.teacherId != null) DeviceStateRepository.publish(this)
                }
            }
        } catch (_: Throwable) {
        }
    }

    private fun connectDevice() {
        if (busy || !firebaseReady) return
        val code = codeInput.text.toString().trim().uppercase()
        if (code.length != 6) {
            pairingStatus.text = "Enter the 6-character pairing code from TuitionBook."
            return
        }
        busy = true
        connectButton.isEnabled = false
        pairingStatus.text = "Pairing…"

        scope.launch {
            try {
                val payload = mapOf(
                    "code" to code,
                    "deviceName" to "${Build.MANUFACTURER} ${Build.MODEL}".trim(),
                    "androidVersion" to Build.VERSION.RELEASE,
                    "appVersion" to BuildConfig.VERSION_NAME,
                )
                val callable = FirebaseFunctions.getInstance().getHttpsCallable("claimDevice")
                val result = callable.call(payload).await()
                val data = result.data as? Map<*, *> ?: error("Empty reply from the server.")
                val customToken = data["customToken"] as? String ?: error("Missing device token.")
                val teacherId = data["teacherId"] as? String ?: error("Missing teacher id.")
                val deviceId = data["deviceId"] as? String ?: error("Missing device id.")
                val dailyLimit = (data["dailyLimit"] as? Number)?.toInt() ?: 50

                FirebaseAuth.getInstance().signInWithCustomToken(customToken).await()
                prefs.teacherId = teacherId
                prefs.deviceId = deviceId
                prefs.selectedSimId = -1
                prefs.dailyLimit = dailyLimit

                DeviceStateRepository.startHeartbeat(applicationContext)
                DeviceStateRepository.publish(applicationContext)
                fetchFcmToken()
                WorkScheduler.schedulePeriodic(applicationContext)
                WorkScheduler.runNow(applicationContext)
                pairingStatus.text = ""
                codeInput.setText("")
                showSetup()

                // Ask for the main permission straight away; the teacher can
                // also press each permission button on the next screen.
                if (ContextCompat.checkSelfPermission(this@MainActivity, Manifest.permission.SEND_SMS) !=
                    android.content.pm.PackageManager.PERMISSION_GRANTED
                ) {
                    prefs.askedSms = true
                    requestSms.launch(Manifest.permission.SEND_SMS)
                }
            } catch (error: Exception) {
                val message = error.message ?: "Could not pair. Check the internet connection."
                pairingStatus.text = message.replaceFirstChar { it.uppercase() }
            } finally {
                busy = false
                connectButton.isEnabled = true
            }
        }
    }

    private fun grantPermission(permission: String, kind: String) {
        val granted = ContextCompat.checkSelfPermission(this, permission) ==
            android.content.pm.PackageManager.PERMISSION_GRANTED
        if (granted) return

        val alreadyAsked = when (kind) {
            "sms" -> prefs.askedSms
            "phone" -> prefs.askedPhone
            else -> prefs.askedNotifications
        }
        if (alreadyAsked) {
            // Android will not show the dialog again after a denial: send the
            // teacher to this app's page in Android settings instead.
            openAppSettings()
            return
        }
        when (kind) {
            "sms" -> {
                prefs.askedSms = true
                requestSms.launch(permission)
            }
            "phone" -> {
                prefs.askedPhone = true
                requestPhone.launch(permission)
            }
            "notifications" -> {
                prefs.askedNotifications = true
                requestNotifications.launch(permission)
            }
        }
    }

    private fun openAppSettings() {
        try {
            val intent = Intent(
                Settings.ACTION_APPLICATION_DETAILS_SETTINGS,
                Uri.parse("package:$packageName"),
            )
            startActivity(intent)
        } catch (_: Throwable) {
            try {
                startActivity(Intent(Settings.ACTION_SETTINGS))
            } catch (_: Throwable) {
            }
        }
    }

    private fun openBatterySettings() {
        try {
            startActivity(Intent(Settings.ACTION_IGNORE_BATTERY_OPTIMIZATION_SETTINGS))
        } catch (_: Throwable) {
            try {
                startActivity(Intent(Settings.ACTION_SETTINGS))
            } catch (_: Throwable) {
            }
        }
    }

    private fun saveSelectedSim() {
        val checkedId = simGroup.checkedRadioButtonId
        if (checkedId == View.NO_ID) {
            simStatus.text = "Choose a SIM from the list first."
            return
        }
        val button = findViewById<RadioButton>(checkedId)
        val subscriptionId = button.tag as? Int ?: return
        prefs.selectedSimId = subscriptionId
        DeviceStateRepository.publish(this)
        afterSetupChange()
    }

    private fun afterSetupChange() {
        DeviceStateRepository.publish(this)
        refreshUi()
    }

    private fun refreshUi() {
        val info: SetupInfo = SetupState.compute(this, prefs)

        permissionStatus.text = buildString {
            append("SMS permit: ${label(info.sendSms)}")
            append(" · Phone state: ${label(info.readPhoneState)}")
            append(" · Notifications: ${label(info.notifications)}")
        }
        grantSmsButton.visibility = if (info.sendSms == "granted") View.GONE else View.VISIBLE
        grantPhoneButton.visibility = if (info.readPhoneState == "granted") View.GONE else View.VISIBLE
        grantNotificationsButton.visibility = if (info.notifications == "granted") View.GONE else View.VISIBLE
        if (info.sendSms == "denied" || info.readPhoneState == "denied") {
            grantSmsButton.text = if (info.sendSms == "denied") "Open Android settings for SMS permission" else "Allow SMS permission"
            grantPhoneButton.text = if (info.readPhoneState == "denied") "Open Android settings for phone permission" else "Allow phone state (to read SIM cards)"
            grantNotificationsButton.text = if (info.notifications == "denied") "Open Android settings for notifications" else "Allow notifications"
        }

        if (info.readPhoneState != "granted") {
            simGroup.removeAllViews()
            simStatus.text = "Allow phone state first so the app can read your SIM cards."
            saveSimButton.visibility = View.GONE
        } else if (info.sims.isEmpty()) {
            simGroup.removeAllViews()
            simStatus.text = "No active SIM card found. Insert an active SIM and try again."
            saveSimButton.visibility = View.GONE
        } else if (info.sims.size == 1) {
            simGroup.removeAllViews()
            simStatus.text = "Single SIM: ${info.sims.first().label()} will send the messages."
            saveSimButton.visibility = View.GONE
        } else {
            val existingIds = (0 until simGroup.childCount).mapNotNull {
                (simGroup.getChildAt(it) as? RadioButton)?.tag as? Int
            }
            val wantedIds = info.sims.map { it.subscriptionId }
            if (existingIds != wantedIds) {
                simGroup.removeAllViews()
                for (sim in info.sims) {
                    val radio = RadioButton(this).apply {
                        text = sim.label()
                        tag = sim.subscriptionId
                        id = View.generateViewId()
                        textSize = 14f
                    }
                    simGroup.addView(radio)
                    if (info.selectedSimId == sim.subscriptionId) {
                        simGroup.check(radio.id)
                    }
                }
            } else {
                for (index in 0 until simGroup.childCount) {
                    val radio = simGroup.getChildAt(index) as? RadioButton ?: continue
                    if ((radio.tag as? Int) == info.selectedSimId) simGroup.check(radio.id)
                }
            }
            simStatus.text = "This phone has ${info.sims.size} SIM cards. Choose the one that should send SMS, then save."
            saveSimButton.visibility = if (info.selectedSimId == null) View.VISIBLE else View.GONE
        }

        connectionStatus.text = when (info.status) {
            "ready" -> "Connected — ready to send SMS"
            "permission_denied" -> "Permission denied — allow the permission above"
            "unsupported" -> "Unsupported Android configuration"
            else -> "Finish setup"
        }
        val selectedSim = info.sims.firstOrNull { it.subscriptionId == info.selectedSimId }
        statusDetail.text = buildString {
            if (info.unsupportedReason != null) {
                append(info.unsupportedReason)
                append("\n")
            }
            if (info.status == "ready") {
                append("Sender SIM: ${selectedSim?.label() ?: "default SIM"}")
                append("\nYou can close this app and use TuitionBook. Keep this phone on and connected to the internet.")
                append("\nDaily limit: ${prefs.dailyLimit} messages · sent today: ${prefs.dailyCount()}")
            } else {
                append("Complete the steps above. The status in TuitionBook updates automatically.")
            }
        }

        if (isPaired()) {
            val teacherId = prefs.teacherId
            val deviceId = prefs.deviceId
            if (teacherId != null && deviceId != null) {
                QueueListener.start(applicationContext, teacherId, deviceId)
            }
            if (info.status == "ready") {
                WorkScheduler.runNow(applicationContext)
            }
            DeviceStateRepository.publish(this)
        }
    }

    private fun label(value: String): String = when (value) {
        "granted" -> "allowed"
        "denied" -> "denied"
        else -> "not requested"
    }
}
