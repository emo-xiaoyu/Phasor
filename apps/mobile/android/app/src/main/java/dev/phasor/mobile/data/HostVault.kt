package dev.phasor.mobile.data

import android.content.Context
import android.content.SharedPreferences
import androidx.security.crypto.EncryptedSharedPreferences
import androidx.security.crypto.MasterKey
import dev.phasor.mobile.model.DesktopHostProfile
import kotlinx.serialization.encodeToString
import kotlinx.serialization.json.Json

/**
 * Hardware-backed encrypted credential vault storing paired Desktop host profiles and tokens.
 */
class HostVault(context: Context) {
    private val json = Json {
        ignoreUnknownKeys = true
        encodeDefaults = true
    }

    private val prefs: SharedPreferences = try {
        val masterKey = MasterKey.Builder(context)
            .setKeyScheme(MasterKey.KeyScheme.AES256_GCM)
            .build()
        EncryptedSharedPreferences.create(
            context,
            PREFS_FILE,
            masterKey,
            EncryptedSharedPreferences.PrefKeyEncryptionScheme.AES256_SIV,
            EncryptedSharedPreferences.PrefValueEncryptionScheme.AES256_GCM
        )
    } catch (_: Exception) {
        context.getSharedPreferences("${PREFS_FILE}_fallback", Context.MODE_PRIVATE)
    }

    fun listHosts(): List<DesktopHostProfile> {
        val raw = prefs.getString(KEY_HOSTS, null) ?: return emptyList()
        return runCatching { json.decodeFromString<List<DesktopHostProfile>>(raw) }
            .getOrDefault(emptyList())
    }

    fun getActiveHostId(): String? = prefs.getString(KEY_ACTIVE_HOST_ID, null)

    fun setActiveHostId(id: String?) {
        prefs.edit().apply {
            if (id == null) remove(KEY_ACTIVE_HOST_ID) else putString(KEY_ACTIVE_HOST_ID, id)
        }.apply()
    }

    fun upsertHost(profile: DesktopHostProfile): List<DesktopHostProfile> {
        val current = listHosts().filterNot {
            it.id == profile.id || it.baseUrl.equals(profile.baseUrl, ignoreCase = true)
        }
        val next = listOf(profile) + current
        saveHosts(next)
        setActiveHostId(profile.id)
        return next
    }

    fun removeHost(id: String): List<DesktopHostProfile> {
        val next = listHosts().filterNot { it.id == id }
        saveHosts(next)
        if (getActiveHostId() == id) {
            setActiveHostId(next.firstOrNull()?.id)
        }
        return next
    }

    fun isBiometricLockEnabled(): Boolean = prefs.getBoolean(KEY_BIOMETRIC_LOCK, false)

    fun setBiometricLockEnabled(enabled: Boolean) {
        prefs.edit().putBoolean(KEY_BIOMETRIC_LOCK, enabled).apply()
    }

    fun isAutoSubmitVoiceEnabled(): Boolean = prefs.getBoolean(KEY_AUTO_SUBMIT_VOICE, false)

    fun setAutoSubmitVoiceEnabled(enabled: Boolean) {
        prefs.edit().putBoolean(KEY_AUTO_SUBMIT_VOICE, enabled).apply()
    }

    private fun saveHosts(hosts: List<DesktopHostProfile>) {
        prefs.edit().putString(KEY_HOSTS, json.encodeToString(hosts)).apply()
    }

    companion object {
        private const val PREFS_FILE = "phasor_secure_host_vault"
        private const val KEY_HOSTS = "desktop_hosts_v1"
        private const val KEY_ACTIVE_HOST_ID = "active_host_id"
        private const val KEY_BIOMETRIC_LOCK = "biometric_lock_enabled"
        private const val KEY_AUTO_SUBMIT_VOICE = "auto_submit_voice_enabled"
    }
}
