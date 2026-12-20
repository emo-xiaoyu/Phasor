package dev.phasor.mobile.data

import android.content.Context
import android.content.Intent
import android.media.MediaRecorder
import android.os.Build
import android.os.Bundle
import android.os.Handler
import android.os.Looper
import android.speech.RecognitionListener
import android.speech.RecognizerIntent
import android.speech.SpeechRecognizer
import android.speech.tts.TextToSpeech
import android.speech.tts.UtteranceProgressListener
import android.util.Base64
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.flow.update
import java.io.File
import java.util.Locale

data class VoiceUiState(
    val listening: Boolean = false,
    val transcribing: Boolean = false,
    val interimText: String = "",
    val audioLevel: Float = 0f,
    val error: String? = null,
    val toast: String? = null,
    val speakingMessageId: String? = null
)

object VoiceTextSanitizer {
    private val codeBlockRegex = Regex("```[\\s\\S]*?```")
    private val inlineCodeRegex = Regex("`([^`]+)`")
    private val imageRegex = Regex("!\\[([^\\]]*)\\]\\([^)]+\\)")
    private val linkRegex = Regex("\\[([^\\]]+)\\]\\([^)]+\\)")
    private val urlRegex = Regex("https?://\\S+")
    private val headingRegex = Regex("(?m)^#{1,6}\\s+")
    private val markdownCharsRegex = Regex("[*_~>]+")
    private val multiSpaceRegex = Regex("\\s+")

    fun stripMarkdown(raw: String): String {
        return raw
            .replace(codeBlockRegex, " 代码块已省略 ")
            .replace(inlineCodeRegex, "$1")
            .replace(imageRegex, "$1")
            .replace(linkRegex, "$1")
            .replace(urlRegex, "")
            .replace(headingRegex, "")
            .replace(markdownCharsRegex, " ")
            .replace(multiSpaceRegex, " ")
            .trim()
            .take(1800)
    }
}

/**
 * Coordinates native Android SpeechRecognizer STT (with MediaRecorder -> Desktop Whisper fallback)
 * and system TextToSpeech read-aloud.
 */
class VoiceAssistantController(
    private val context: Context
) {
    private val mainHandler = Handler(Looper.getMainLooper())
    private val _state = MutableStateFlow(VoiceUiState())
    val state: StateFlow<VoiceUiState> = _state.asStateFlow()

    private var speechRecognizer: SpeechRecognizer? = null
    private var mediaRecorder: MediaRecorder? = null
    private var recordingFile: File? = null
    private var usingMediaFallback = false

    private var onFinalTextCallback: ((String) -> Unit)? = null
    private var onAudioFallbackCallback: ((String, String) -> Unit)? = null

    private var tts: TextToSpeech? = null
    private var ttsReady = false
    private var ttsInitializing = false
    private var pendingSpeak: Pair<String, String>? = null
    private val cjkRegex = Regex("[\\u4E00-\\u9FFF]")

    fun startListening(
        onFinalText: (String) -> Unit,
        onAudioFallback: (audioBase64: String, mimeType: String) -> Unit
    ) {
        mainHandler.post {
            stopSpeaking()
            onFinalTextCallback = onFinalText
            onAudioFallbackCallback = onAudioFallback
            _state.update {
                it.copy(
                    listening = true,
                    transcribing = false,
                    interimText = "",
                    audioLevel = 0.2f,
                    error = null,
                    toast = null
                )
            }

            if (SpeechRecognizer.isRecognitionAvailable(context)) {
                usingMediaFallback = false
                startSystemSpeechRecognizer()
            } else {
                usingMediaFallback = true
                startMediaRecorderFallback()
            }
        }
    }

    fun stopListening() {
        mainHandler.post {
            if (!_state.value.listening) return@post
            if (usingMediaFallback) {
                finishMediaRecorderFallback()
            } else {
                runCatching { speechRecognizer?.stopListening() }
                val partial = _state.value.interimText.trim()
                _state.update { it.copy(listening = false, audioLevel = 0f) }
                if (partial.isNotEmpty()) {
                    val cb = onFinalTextCallback
                    onFinalTextCallback = null
                    cb?.invoke(partial)
                }
            }
        }
    }

    fun setTranscribing(active: Boolean) {
        _state.update { it.copy(transcribing = active) }
    }

    fun showToast(message: String?) {
        _state.update { it.copy(toast = message, error = null) }
        if (!message.isNullOrBlank()) {
            mainHandler.postDelayed({
                _state.update { cur -> if (cur.toast == message) cur.copy(toast = null) else cur }
            }, 3000L)
        }
    }

    fun showError(message: String?) {
        _state.update { it.copy(listening = false, transcribing = false, error = message, audioLevel = 0f) }
        if (!message.isNullOrBlank()) {
            mainHandler.postDelayed({
                _state.update { cur -> if (cur.error == message) cur.copy(error = null) else cur }
            }, 4000L)
        }
    }

    fun toggleSpeak(messageId: String, rawText: String) {
        mainHandler.post {
            if (_state.value.speakingMessageId == messageId) {
                stopSpeaking()
                return@post
            }
            val clean = VoiceTextSanitizer.stripMarkdown(rawText)
            if (clean.isBlank()) return@post

            if (ttsReady && tts != null) {
                speakNow(messageId, clean)
            } else {
                pendingSpeak = messageId to clean
                ensureTtsInitialized()
            }
        }
    }

    fun stopSpeaking() {
        mainHandler.post {
            runCatching { tts?.stop() }
            pendingSpeak = null
            _state.update { it.copy(speakingMessageId = null) }
        }
    }

    fun release() {
        mainHandler.post {
            runCatching { speechRecognizer?.destroy() }
            speechRecognizer = null
            releaseMediaRecorder()
            runCatching {
                tts?.stop()
                tts?.shutdown()
            }
            tts = null
            ttsReady = false
            ttsInitializing = false
        }
    }

    private fun startSystemSpeechRecognizer() {
        runCatching { speechRecognizer?.destroy() }
        val recognizer = SpeechRecognizer.createSpeechRecognizer(context)
        speechRecognizer = recognizer

        recognizer.setRecognitionListener(object : RecognitionListener {
            override fun onReadyForSpeech(params: Bundle?) {
                _state.update { it.copy(listening = true, error = null) }
            }

            override fun onBeginningOfSpeech() {}

            override fun onRmsChanged(rmsdB: Float) {
                val normalized = ((rmsdB + 2f) / 12f).coerceIn(0.15f, 1f)
                _state.update { it.copy(audioLevel = normalized) }
            }

            override fun onBufferReceived(buffer: ByteArray?) {}

            override fun onEndOfSpeech() {
                _state.update { it.copy(listening = false, audioLevel = 0f) }
            }

            override fun onError(error: Int) {
                val partial = _state.value.interimText.trim()
                _state.update { it.copy(listening = false, audioLevel = 0f) }
                if (partial.isNotEmpty() && (error == SpeechRecognizer.ERROR_SPEECH_TIMEOUT || error == SpeechRecognizer.ERROR_NO_MATCH)) {
                    val cb = onFinalTextCallback
                    onFinalTextCallback = null
                    cb?.invoke(partial)
                    return
                }
                val msg = when (error) {
                    SpeechRecognizer.ERROR_AUDIO -> "麦克风采集失败，请检查录音权限"
                    SpeechRecognizer.ERROR_INSUFFICIENT_PERMISSIONS -> "请先授予麦克风录音权限"
                    SpeechRecognizer.ERROR_NETWORK, SpeechRecognizer.ERROR_NETWORK_TIMEOUT -> "系统语音服务网络超时，请重试"
                    SpeechRecognizer.ERROR_NO_MATCH, SpeechRecognizer.ERROR_SPEECH_TIMEOUT -> "未识别到语音内容"
                    else -> "语音识别中断 ($error)"
                }
                onFinalTextCallback = null
                showError(msg)
            }

            override fun onResults(results: Bundle?) {
                val text = results
                    ?.getStringArrayList(SpeechRecognizer.RESULTS_RECOGNITION)
                    ?.firstOrNull()
                    ?.trim()
                    .orEmpty()
                val fallback = text.ifBlank { _state.value.interimText.trim() }
                _state.update { it.copy(listening = false, interimText = "", audioLevel = 0f) }
                val cb = onFinalTextCallback
                onFinalTextCallback = null
                if (fallback.isNotBlank()) {
                    cb?.invoke(fallback)
                }
            }

            override fun onPartialResults(partialResults: Bundle?) {
                val partial = partialResults
                    ?.getStringArrayList(SpeechRecognizer.RESULTS_RECOGNITION)
                    ?.firstOrNull()
                    ?.trim()
                    .orEmpty()
                if (partial.isNotBlank()) {
                    _state.update { it.copy(interimText = partial) }
                }
            }

            override fun onEvent(eventType: Int, params: Bundle?) {}
        })

        val intent = Intent(RecognizerIntent.ACTION_RECOGNIZE_SPEECH).apply {
            putExtra(RecognizerIntent.EXTRA_LANGUAGE_MODEL, RecognizerIntent.LANGUAGE_MODEL_FREE_FORM)
            putExtra(RecognizerIntent.EXTRA_LANGUAGE, "zh-CN")
            putExtra(RecognizerIntent.EXTRA_PARTIAL_RESULTS, true)
            putExtra(RecognizerIntent.EXTRA_MAX_RESULTS, 1)
        }
        runCatching {
            recognizer.startListening(intent)
        }.onFailure {
            // Seamlessly fall back to desktop Whisper recording if system recognizer fails to bind
            usingMediaFallback = true
            startMediaRecorderFallback()
        }
    }

    private fun startMediaRecorderFallback() {
        releaseMediaRecorder()
        val outFile = File(context.cacheDir, "phasor_voice_capture.m4a")
        if (outFile.exists()) outFile.delete()
        recordingFile = outFile

        try {
            val recorder = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
                MediaRecorder(context)
            } else {
                @Suppress("DEPRECATION")
                MediaRecorder()
            }
            recorder.setAudioSource(MediaRecorder.AudioSource.MIC)
            recorder.setOutputFormat(MediaRecorder.OutputFormat.MPEG_4)
            recorder.setAudioEncoder(MediaRecorder.AudioEncoder.AAC)
            recorder.setAudioEncodingBitRate(64000)
            recorder.setAudioSamplingRate(16000)
            recorder.setOutputFile(outFile.absolutePath)
            recorder.prepare()
            recorder.start()
            mediaRecorder = recorder
            _state.update { it.copy(listening = true, interimText = "录音中，说完再点一次转写...") }
        } catch (err: Exception) {
            releaseMediaRecorder()
            showError(err.message ?: "无法启动录音，请检查麦克风权限")
        }
    }

    private fun finishMediaRecorderFallback() {
        val file = recordingFile
        try {
            mediaRecorder?.stop()
        } catch (_: Exception) {
            // ignore short recording stop error
        }
        releaseMediaRecorder()
        _state.update { it.copy(listening = false, interimText = "", audioLevel = 0f) }

        if (file != null && file.isFile && file.length() > 256L) {
            val b64 = Base64.encodeToString(file.readBytes(), Base64.NO_WRAP)
            file.delete()
            val cb = onAudioFallbackCallback
            onAudioFallbackCallback = null
            cb?.invoke(b64, "audio/mp4")
        } else {
            showError("录音时间过短，未采集到语音")
        }
    }

    private fun releaseMediaRecorder() {
        runCatching { mediaRecorder?.release() }
        mediaRecorder = null
    }

    private fun ensureTtsInitialized() {
        if ((ttsReady && tts != null) || ttsInitializing) {
            return
        }
        ttsInitializing = true
        val engine = TextToSpeech(context) { status ->
            mainHandler.post {
                ttsInitializing = false
                if (status == TextToSpeech.SUCCESS) {
                    ttsReady = true
                    tts?.language = Locale.SIMPLIFIED_CHINESE
                    tts?.setSpeechRate(1.05f)
                    tts?.setOnUtteranceProgressListener(object : UtteranceProgressListener() {
                        override fun onStart(utteranceId: String?) {}
                        override fun onDone(utteranceId: String?) {
                            _state.update { cur ->
                                if (cur.speakingMessageId == utteranceId) cur.copy(speakingMessageId = null) else cur
                            }
                        }

                        @Deprecated("Deprecated in Java")
                        override fun onError(utteranceId: String?) {
                            _state.update { cur ->
                                if (cur.speakingMessageId == utteranceId) cur.copy(speakingMessageId = null) else cur
                            }
                        }
                    })
                    pendingSpeak?.let { (id, txt) ->
                        pendingSpeak = null
                        speakNow(id, txt)
                    }
                } else {
                    runCatching { tts?.shutdown() }
                    tts = null
                    ttsReady = false
                    pendingSpeak = null
                    showError("系统语音朗读引擎不可用")
                }
            }
        }
        tts = engine
    }

    private fun speakNow(messageId: String, cleanText: String) {
        val engine = tts ?: return
        val targetLocale = if (cjkRegex.containsMatchIn(cleanText)) Locale.SIMPLIFIED_CHINESE else Locale.US
        runCatching { engine.language = targetLocale }
        _state.update { it.copy(speakingMessageId = messageId) }
        engine.speak(cleanText, TextToSpeech.QUEUE_FLUSH, null, messageId)
    }
}
