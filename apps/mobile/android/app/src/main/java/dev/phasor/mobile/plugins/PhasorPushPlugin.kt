package dev.phasor.mobile.plugins

import android.app.NotificationChannel
import android.app.NotificationManager
import android.content.Context
import android.os.Build
import com.getcapacitor.JSObject
import com.getcapacitor.Plugin
import com.getcapacitor.PluginCall
import com.getcapacitor.PluginMethod
import com.getcapacitor.annotation.CapacitorPlugin
import com.google.firebase.messaging.FirebaseMessaging

@CapacitorPlugin(name = "PhasorPush")
class PhasorPushPlugin : Plugin() {
    companion object {
        const val APPROVAL_CHANNEL_ID = "phasor_approvals"
        const val STATUS_CHANNEL_ID = "phasor_status"
    }

    override fun load() {
        super.load()
        ensureNotificationChannels()
    }

    private fun ensureNotificationChannels() {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.O) return
        val mgr = context.getSystemService(Context.NOTIFICATION_SERVICE) as NotificationManager

        val approvalChannel = NotificationChannel(
            APPROVAL_CHANNEL_ID,
            "Phasor Approvals",
            NotificationManager.IMPORTANCE_HIGH
        ).apply {
            description = "High-priority agent approval requests requiring immediate confirmation"
            enableVibration(true)
        }

        val statusChannel = NotificationChannel(
            STATUS_CHANNEL_ID,
            "Phasor Task Updates",
            NotificationManager.IMPORTANCE_DEFAULT
        ).apply {
            description = "Task completions, rate-limit handovers, and bot briefings"
        }

        mgr.createNotificationChannel(approvalChannel)
        mgr.createNotificationChannel(statusChannel)
    }

    @PluginMethod
    fun registerPush(call: PluginCall) {
        FirebaseMessaging.getInstance().token
            .addOnSuccessListener { token ->
                val ret = JSObject()
                ret.put("granted", !token.isNullOrBlank())
                ret.put("token", token ?: "")
                call.resolve(ret)
            }
            .addOnFailureListener { err ->
                val ret = JSObject()
                ret.put("granted", false)
                ret.put("token", "")
                ret.put("error", err.message ?: "FCM registration failed")
                call.resolve(ret)
            }
    }

    @PluginMethod
    fun setBadgeCount(call: PluginCall) {
        val count = (call.getInt("count") ?: 0).coerceAtLeast(0)
        val ret = JSObject()
        ret.put("ok", true)
        ret.put("count", count)
        call.resolve(ret)
    }

    fun emitPushAction(actionId: String, approvalId: String?, taskId: String?) {
        val payload = JSObject()
        payload.put("actionId", actionId)
        if (!approvalId.isNullOrBlank()) payload.put("approvalId", approvalId)
        if (!taskId.isNullOrBlank()) payload.put("taskId", taskId)
        notifyListeners("pushAction", payload)
    }
}
