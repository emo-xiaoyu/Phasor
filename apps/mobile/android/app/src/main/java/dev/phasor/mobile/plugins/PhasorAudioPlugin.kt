package dev.phasor.mobile.plugins

import android.content.Context
import android.content.Intent
import android.media.AudioManager
import android.media.audiofx.AcousticEchoCanceler
import android.media.audiofx.NoiseSuppressor
import android.os.Bundle
import android.speech.RecognitionListener
import android.speech.RecognizerIntent
import android.speech.SpeechRecognizer
import com.getcapacitor.JSObject
import com.getcapacitor.Plugin
import com.getcapacitor.PluginCall
import com.getcapacitor.PluginMethod
import com.getcapacitor.annotation.CapacitorPlugin

@CapacitorPlugin(name = "PhasorAudio")
class PhasorAudioPlugin : Plugin() {
    private var speechRecognizer: SpeechRecognizer? = null
    private var activeCall: PluginCall? = null
    private var latestText: String = ""

    @PluginMethod
    fun configureTwoWayAudio(call: PluginCall) {
        val enableAec = call.getBoolean("enableEchoCancellation", true) ?: true
        val allowBt = call.getBoolean("allowBluetooth", true) ?: true
        val audioManager = context.getSystemService(Context.AUDIO_SERVICE) as AudioManager

        audioManager.mode = if (enableAec) {
            AudioManager.MODE_IN_COMMUNICATION
        } else {
            AudioManager.MODE_NORMAL
        }
        audioManager.isSpeakerphoneOn = !allowBt

        val ret = JSObject()
        ret.put("active", true)
        ret.put("aecAvailable", AcousticEchoCanceler.isAvailable())
        ret.put("nsAvailable", NoiseSuppressor.isAvailable())
        call.resolve(ret)
    }

    @PluginMethod
    fun startDictation(call: PluginCall) {
        val locale = call.getString("locale") ?: "zh-CN"
        activity.runOnUiThread {
            if (!SpeechRecognizer.isRecognitionAvailable(context)) {
                call.reject("Android SpeechRecognizer is unavailable on this device")
                return@runOnUiThread
            }
            cleanupRecognizer()
            activeCall = call
            latestText = ""

            val recognizer = SpeechRecognizer.createSpeechRecognizer(context)
            speechRecognizer = recognizer
            recognizer.setRecognitionListener(object : RecognitionListener {
                override fun onReadyForSpeech(params: Bundle?) {}
                override fun onBeginningOfSpeech() {}
                override fun onRmsChanged(rmsdB: Float) {}
                override fun onBufferReceived(buffer: ByteArray?) {}
                override fun onEndOfSpeech() {}
                override fun onEvent(eventType: Int, params: Bundle?) {}

                override fun onPartialResults(partialResults: Bundle?) {
                    val list = partialResults?.getStringArrayList(SpeechRecognizer.RESULTS_RECOGNITION)
                    val text = list?.firstOrNull() ?: return
                    latestText = text
                    val ev = JSObject()
                    ev.put("text", text)
                    notifyListeners("dictationPartial", ev)
                }

                override fun onResults(results: Bundle?) {
                    val list = results?.getStringArrayList(SpeechRecognizer.RESULTS_RECOGNITION)
                    val text = list?.firstOrNull() ?: latestText
                    finishDictation(text)
                }

                override fun onError(error: Int) {
                    finishDictation(latestText)
                }
            })

            val intent = Intent(RecognizerIntent.ACTION_RECOGNIZE_SPEECH).apply {
                putExtra(RecognizerIntent.EXTRA_LANGUAGE_MODEL, RecognizerIntent.LANGUAGE_MODEL_FREE_FORM)
                putExtra(RecognizerIntent.EXTRA_LANGUAGE, locale)
                putExtra(RecognizerIntent.EXTRA_PARTIAL_RESULTS, true)
            }
            recognizer.startListening(intent)
        }
    }

    @PluginMethod
    fun stopDictation(call: PluginCall) {
        activity.runOnUiThread {
            speechRecognizer?.stopListening()
            finishDictation(latestText)
            val ret = JSObject()
            ret.put("ok", true)
            call.resolve(ret)
        }
    }

    private fun finishDictation(finalText: String) {
        val pending = activeCall
        activeCall = null
        cleanupRecognizer()
        if (pending != null) {
            val ret = JSObject()
            ret.put("text", finalText)
            pending.resolve(ret)
        }
    }

    private fun cleanupRecognizer() {
        speechRecognizer?.destroy()
        speechRecognizer = null
    }
}
