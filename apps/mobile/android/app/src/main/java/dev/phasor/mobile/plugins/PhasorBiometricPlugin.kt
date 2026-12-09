package dev.phasor.mobile.plugins

import androidx.biometric.BiometricManager
import androidx.biometric.BiometricPrompt
import androidx.core.content.ContextCompat
import androidx.core.view.ViewCompat
import androidx.core.view.WindowInsetsCompat
import androidx.fragment.app.FragmentActivity
import com.getcapacitor.JSObject
import com.getcapacitor.Plugin
import com.getcapacitor.PluginCall
import com.getcapacitor.PluginMethod
import com.getcapacitor.annotation.CapacitorPlugin

@CapacitorPlugin(name = "PhasorBiometric")
class PhasorBiometricPlugin : Plugin() {
    private var keepAliveActive = false

    @PluginMethod
    fun authenticate(call: PluginCall) {
        val reason = call.getString("reason") ?: "Unlock Phasor remote workbench"
        val hostActivity = activity as? FragmentActivity
        if (hostActivity == null) {
            val ret = JSObject()
            ret.put("authenticated", true)
            ret.put("biometryType", "none")
            call.resolve(ret)
            return
        }

        val authenticators = BiometricManager.Authenticators.BIOMETRIC_STRONG or
            BiometricManager.Authenticators.DEVICE_CREDENTIAL
        val canAuth = BiometricManager.from(context).canAuthenticate(authenticators)
        if (canAuth != BiometricManager.BIOMETRIC_SUCCESS) {
            val ret = JSObject()
            ret.put("authenticated", true)
            ret.put("biometryType", "none")
            call.resolve(ret)
            return
        }

        hostActivity.runOnUiThread {
            val executor = ContextCompat.getMainExecutor(context)
            val prompt = BiometricPrompt(
                hostActivity,
                executor,
                object : BiometricPrompt.AuthenticationCallback() {
                    override fun onAuthenticationSucceeded(result: BiometricPrompt.AuthenticationResult) {
                        val ret = JSObject()
                        ret.put("authenticated", true)
                        ret.put("biometryType", "biometric")
                        call.resolve(ret)
                    }

                    override fun onAuthenticationError(errorCode: Int, errString: CharSequence) {
                        val ret = JSObject()
                        ret.put("authenticated", false)
                        ret.put("biometryType", "biometric")
                        call.resolve(ret)
                    }
                }
            )
            val info = BiometricPrompt.PromptInfo.Builder()
                .setTitle("Phasor")
                .setSubtitle(reason)
                .setAllowedAuthenticators(authenticators)
                .build()
            prompt.authenticate(info)
        }
    }

    @PluginMethod
    fun getSafeAreaInsets(call: PluginCall) {
        activity.runOnUiThread {
            val rootView = activity.window?.decorView
            val insets = rootView?.let {
                ViewCompat.getRootWindowInsets(it)?.getInsets(WindowInsetsCompat.Type.systemBars())
            }
            val density = context.resources.displayMetrics.density.coerceAtLeast(1f)
            val ret = JSObject()
            ret.put("top", ((insets?.top ?: 0) / density).toDouble())
            ret.put("bottom", ((insets?.bottom ?: 0) / density).toDouble())
            ret.put("left", ((insets?.left ?: 0) / density).toDouble())
            ret.put("right", ((insets?.right ?: 0) / density).toDouble())
            call.resolve(ret)
        }
    }

    @PluginMethod
    fun setBackgroundKeepAlive(call: PluginCall) {
        keepAliveActive = call.getBoolean("enabled", false) ?: false
        val ret = JSObject()
        ret.put("active", keepAliveActive)
        call.resolve(ret)
    }
}
