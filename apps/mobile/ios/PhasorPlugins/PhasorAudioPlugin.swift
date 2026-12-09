import Foundation
import AVFoundation
import Capacitor
import Speech

@objc(PhasorAudioPlugin)
public class PhasorAudioPlugin: CAPPlugin, CAPBridgedPlugin {
    public let identifier = "PhasorAudioPlugin"
    public let jsName = "PhasorAudio"
    public let pluginMethods: [CAPPluginMethod] = [
        CAPPluginMethod(name: "configureTwoWayAudio", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "startDictation", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "stopDictation", returnType: CAPPluginReturnPromise)
    ]

    private let audioEngine = AVAudioEngine()
    private var recognitionRequest: SFSpeechAudioBufferRecognitionRequest?
    private var recognitionTask: SFSpeechRecognitionTask?
    private var activeDictationCall: CAPPluginCall?
    private var latestTranscript: String = ""

    @objc func configureTwoWayAudio(_ call: CAPPluginCall) {
        let enableAec = call.getBool("enableEchoCancellation") ?? true
        let allowBt = call.getBool("allowBluetooth") ?? true
        let sampleRate = call.getDouble("sampleRateHz") ?? 24000.0

        do {
            let session = AVAudioSession.sharedInstance()
            var options: AVAudioSession.CategoryOptions = [.defaultToSpeaker]
            if allowBt {
                options.insert(.allowBluetooth)
                options.insert(.allowBluetoothA2DP)
            }
            let mode: AVAudioSession.Mode = enableAec ? .voiceChat : .default
            try session.setCategory(.playAndRecord, mode: mode, options: options)
            try session.setPreferredSampleRate(sampleRate)
            try session.setActive(true, options: .notifyOthersOnDeactivation)
            call.resolve(["active": true])
        } catch {
            call.reject("Failed to configure iOS two-way audio: \(error.localizedDescription)")
        }
    }

    @objc func startDictation(_ call: CAPPluginCall) {
        let localeId = call.getString("locale") ?? "zh-CN"
        SFSpeechRecognizer.requestAuthorization { authStatus in
            guard authStatus == .authorized else {
                call.reject("Speech recognition permission not granted")
                return
            }
            DispatchQueue.main.async {
                self.beginRecognition(localeId: localeId, call: call)
            }
        }
    }

    private func beginRecognition(localeId: String, call: CAPPluginCall) {
        stopInternalEngine()
        guard let recognizer = SFSpeechRecognizer(locale: Locale(identifier: localeId)),
              recognizer.isAvailable else {
            call.reject("SFSpeechRecognizer unavailable for locale \(localeId)")
            return
        }

        latestTranscript = ""
        activeDictationCall = call
        let request = SFSpeechAudioBufferRecognitionRequest()
        request.shouldReportPartialResults = true
        if #available(iOS 13.0, *), recognizer.supportsOnDeviceRecognition {
            request.requiresOnDeviceRecognition = true
        }
        recognitionRequest = request

        let inputNode = audioEngine.inputNode
        let format = inputNode.outputFormat(forBus: 0)
        inputNode.removeTap(onBus: 0)
        inputNode.installTap(onBus: 0, bufferSize: 1024, format: format) { buffer, _ in
            request.append(buffer)
        }

        audioEngine.prepare()
        do {
            try audioEngine.start()
        } catch {
            call.reject("Failed to start audio engine: \(error.localizedDescription)")
            return
        }

        recognitionTask = recognizer.recognitionTask(with: request) { result, error in
            if let result = result {
                self.latestTranscript = result.bestTranscription.formattedString
                self.notifyListeners("dictationPartial", data: ["text": self.latestTranscript])
                if result.isFinal {
                    self.finishDictation()
                }
            }
            if error != nil {
                self.finishDictation()
            }
        }
    }

    @objc func stopDictation(_ call: CAPPluginCall) {
        DispatchQueue.main.async {
            self.finishDictation()
            call.resolve(["ok": true])
        }
    }

    private func finishDictation() {
        stopInternalEngine()
        if let pending = activeDictationCall {
            activeDictationCall = nil
            pending.resolve(["text": latestTranscript])
        }
    }

    private func stopInternalEngine() {
        if audioEngine.isRunning {
            audioEngine.stop()
            audioEngine.inputNode.removeTap(onBus: 0)
        }
        recognitionRequest?.endAudio()
        recognitionRequest = nil
        recognitionTask?.cancel()
        recognitionTask = nil
    }
}
