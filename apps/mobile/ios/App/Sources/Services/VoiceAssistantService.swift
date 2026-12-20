import AVFoundation
import Foundation
import Observation
import Speech

public enum VoiceTextSanitizer {
    public static func stripMarkdown(_ raw: String) -> String {
        var text = raw
        text = replace(text, pattern: "```[\\s\\S]*?```", with: " 代码块已省略 ")
        text = replace(text, pattern: "`([^`]+)`", with: "$1")
        text = replace(text, pattern: "!\\[([^\\]]*)\\]\\([^)]+\\)", with: "$1")
        text = replace(text, pattern: "\\[([^\\]]+)\\]\\([^)]+\\)", with: "$1")
        text = replace(text, pattern: "https?://\\S+", with: "")
        text = replace(text, pattern: "(?m)^#{1,6}\\s+", with: "")
        text = replace(text, pattern: "[*_~>]+", with: " ")
        text = replace(text, pattern: "\\s+", with: " ")
        let trimmed = text.trimmingCharacters(in: .whitespacesAndNewlines)
        if trimmed.count > 1800 {
            return String(trimmed.prefix(1800))
        }
        return trimmed
    }

    private static func replace(_ input: String, pattern: String, with template: String) -> String {
        guard let regex = try? NSRegularExpression(pattern: pattern, options: []) else {
            return input
        }
        let range = NSRange(input.startIndex..<input.endIndex, in: input)
        return regex.stringByReplacingMatches(in: input, options: [], range: range, withTemplate: template)
    }
}

private final class SpeechSynthesizerDelegateBridge: NSObject, AVSpeechSynthesizerDelegate {
    var onSpeechEnded: (() -> Void)?

    func speechSynthesizer(_ synthesizer: AVSpeechSynthesizer, didFinish utterance: AVSpeechUtterance) {
        DispatchQueue.main.async { [weak self] in
            self?.onSpeechEnded?()
        }
    }

    func speechSynthesizer(_ synthesizer: AVSpeechSynthesizer, didCancel utterance: AVSpeechUtterance) {
        DispatchQueue.main.async { [weak self] in
            self?.onSpeechEnded?()
        }
    }
}

@MainActor
@Observable
final class VoiceAssistantService {
    var isListening: Bool = false
    var isTranscribing: Bool = false
    var interimText: String = ""
    var errorMessage: String?
    var toastMessage: String?
    var speakingMessageId: String?

    private let audioEngine = AVAudioEngine()
    private var recognitionRequest: SFSpeechAudioBufferRecognitionRequest?
    private var recognitionTask: SFSpeechRecognitionTask?
    private var onFinalTranscript: ((String) -> Void)?
    private var latestTranscript: String = ""
    private var finalizedCurrentSession: Bool = false
    private var finalizeFallbackTask: Task<Void, Never>?
    private var toastClearTask: Task<Void, Never>?
    private var errorClearTask: Task<Void, Never>?

    private let synthesizer = AVSpeechSynthesizer()
    private let synthBridge = SpeechSynthesizerDelegateBridge()
    private var speakSequence: Int = 0

    init() {
        synthesizer.delegate = synthBridge
        synthBridge.onSpeechEnded = { [weak self] in
            guard let self else { return }
            if !self.synthesizer.isSpeaking {
                self.speakingMessageId = nil
                try? AVAudioSession.sharedInstance().setActive(false, options: .notifyOthersOnDeactivation)
            }
        }
    }

    func startListening(onFinal: @escaping (String) -> Void) {
        if isListening {
            stopListening()
            return
        }
        stopSpeaking()
        errorMessage = nil
        toastMessage = nil

        Task {
            let speechStatus = await requestSpeechAuthorization()
            guard speechStatus == .authorized else {
                showError("请在系统设置中开启语音识别权限")
                return
            }
            let micGranted = await AVAudioApplication.requestRecordPermission()
            guard micGranted else {
                showError("请在系统设置中允许访问麦克风")
                return
            }
            beginRecognitionSession(onFinal: onFinal)
        }
    }

    func stopListening() {
        guard isListening else { return }
        teardownAudioCapture()
        isListening = false

        // Give SFSpeechRecognizer a brief moment to deliver its final result, then finalize fallback.
        finalizeFallbackTask?.cancel()
        finalizeFallbackTask = Task { [weak self] in
            try? await Task.sleep(nanoseconds: 450_000_000)
            guard !Task.isCancelled else { return }
            self?.finalizeSession(with: self?.latestTranscript ?? "")
        }
    }

    func toggleSpeak(messageId: String, rawText: String) {
        if speakingMessageId == messageId {
            stopSpeaking()
            return
        }
        if isListening {
            stopListening()
        }
        let cleaned = VoiceTextSanitizer.stripMarkdown(rawText)
        guard !cleaned.isEmpty else { return }

        speakSequence += 1
        let activeSeq = speakSequence
        if synthesizer.isSpeaking {
            synthesizer.stopSpeaking(at: .immediate)
        }

        let session = AVAudioSession.sharedInstance()
        try? session.setCategory(.playback, mode: .spokenAudio, options: [.duckOthers])
        try? session.setActive(true)

        let utterance = AVSpeechUtterance(string: cleaned)
        let hasCJK = cleaned.unicodeScalars.contains { scalar in
            (0x4E00...0x9FFF).contains(scalar.value)
        }
        utterance.voice = AVSpeechSynthesisVoice(language: hasCJK ? "zh-CN" : "en-US")
        utterance.rate = AVSpeechUtteranceDefaultSpeechRate

        speakingMessageId = messageId
        synthBridge.onSpeechEnded = { [weak self] in
            guard let self, self.speakSequence == activeSeq else { return }
            self.speakingMessageId = nil
            try? AVAudioSession.sharedInstance().setActive(false, options: .notifyOthersOnDeactivation)
        }
        synthesizer.speak(utterance)
    }

    func stopSpeaking() {
        speakSequence += 1
        if synthesizer.isSpeaking {
            synthesizer.stopSpeaking(at: .immediate)
        }
        speakingMessageId = nil
        if !isListening {
            try? AVAudioSession.sharedInstance().setActive(false, options: .notifyOthersOnDeactivation)
        }
    }

    func showToast(_ message: String) {
        toastMessage = message
        toastClearTask?.cancel()
        toastClearTask = Task { [weak self] in
            try? await Task.sleep(nanoseconds: 3_200_000_000)
            guard !Task.isCancelled else { return }
            self?.toastMessage = nil
        }
    }

    func showError(_ message: String) {
        errorMessage = message
        errorClearTask?.cancel()
        errorClearTask = Task { [weak self] in
            try? await Task.sleep(nanoseconds: 4_000_000_000)
            guard !Task.isCancelled else { return }
            self?.errorMessage = nil
        }
    }

    private func requestSpeechAuthorization() async -> SFSpeechRecognizerAuthorizationStatus {
        await withCheckedContinuation { continuation in
            SFSpeechRecognizer.requestAuthorization { status in
                continuation.resume(returning: status)
            }
        }
    }

    private func beginRecognitionSession(onFinal: @escaping (String) -> Void) {
        teardownRecognitionTask()
        teardownAudioCapture()

        let recognizer = SFSpeechRecognizer(locale: Locale(identifier: "zh-CN")) ?? SFSpeechRecognizer()
        guard let recognizer, recognizer.isAvailable else {
            showError("系统语音识别暂不可用，请稍后重试")
            return
        }

        let audioSession = AVAudioSession.sharedInstance()
        do {
            try audioSession.setCategory(.playAndRecord, mode: .measurement, options: [.duckOthers, .defaultToSpeaker])
            try audioSession.setActive(true, options: .notifyOthersOnDeactivation)
        } catch {
            showError("无法启动音频会话：\(error.localizedDescription)")
            return
        }

        let request = SFSpeechAudioBufferRecognitionRequest()
        request.shouldReportPartialResults = true
        if #available(iOS 16.0, *) {
            request.addsPunctuation = true
        }

        let inputNode = audioEngine.inputNode
        let format = inputNode.outputFormat(forBus: 0)
        guard format.sampleRate > 0, format.channelCount > 0 else {
            showError("当前设备暂无可用麦克风输入")
            return
        }

        inputNode.removeTap(onBus: 0)
        inputNode.installTap(onBus: 0, bufferSize: 1024, format: format) { buffer, _ in
            request.append(buffer)
        }

        audioEngine.prepare()
        do {
            try audioEngine.start()
        } catch {
            inputNode.removeTap(onBus: 0)
            showError("麦克风启动失败：\(error.localizedDescription)")
            return
        }

        recognitionRequest = request
        onFinalTranscript = onFinal
        latestTranscript = ""
        finalizedCurrentSession = false
        interimText = ""
        isListening = true

        recognitionTask = recognizer.recognitionTask(with: request) { [weak self] result, error in
            let text = result?.bestTranscription.formattedString
            let isFinal = result?.isFinal ?? false
            let errMessage = error?.localizedDescription

            Task { @MainActor [weak self] in
                guard let self else { return }
                if let text, !text.isEmpty {
                    self.latestTranscript = text
                    self.interimText = text
                }
                if isFinal {
                    self.teardownAudioCapture()
                    self.isListening = false
                    self.finalizeSession(with: self.latestTranscript)
                } else if let errMessage {
                    let hasText = !self.latestTranscript.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty
                    self.teardownAudioCapture()
                    self.isListening = false
                    if hasText {
                        self.finalizeSession(with: self.latestTranscript)
                    } else if !self.finalizedCurrentSession {
                        self.finalizedCurrentSession = true
                        self.interimText = ""
                        self.onFinalTranscript = nil
                        self.teardownRecognitionTask()
                        self.showError(errMessage)
                    }
                }
            }
        }
    }

    private func finalizeSession(with text: String) {
        guard !finalizedCurrentSession else { return }
        finalizedCurrentSession = true
        finalizeFallbackTask?.cancel()
        finalizeFallbackTask = nil

        let callback = onFinalTranscript
        onFinalTranscript = nil
        interimText = ""
        teardownRecognitionTask()

        let cleaned = text.trimmingCharacters(in: .whitespacesAndNewlines)
        if !cleaned.isEmpty {
            callback?(cleaned)
        }
    }

    private func teardownAudioCapture() {
        if audioEngine.isRunning {
            audioEngine.stop()
        }
        audioEngine.inputNode.removeTap(onBus: 0)
        recognitionRequest?.endAudio()
        recognitionRequest = nil
        try? AVAudioSession.sharedInstance().setActive(false, options: .notifyOthersOnDeactivation)
    }

    private func teardownRecognitionTask() {
        recognitionTask?.cancel()
        recognitionTask = nil
    }
}
