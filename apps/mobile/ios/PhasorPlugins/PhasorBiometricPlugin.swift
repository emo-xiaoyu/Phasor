import Foundation
import Capacitor
import LocalAuthentication
import UIKit

@objc(PhasorBiometricPlugin)
public class PhasorBiometricPlugin: CAPPlugin, CAPBridgedPlugin {
    public let identifier = "PhasorBiometricPlugin"
    public let jsName = "PhasorBiometric"
    public let pluginMethods: [CAPPluginMethod] = [
        CAPPluginMethod(name: "authenticate", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "getSafeAreaInsets", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "setBackgroundKeepAlive", returnType: CAPPluginReturnPromise)
    ]

    private var backgroundTaskId: UIBackgroundTaskIdentifier = .invalid

    @objc func authenticate(_ call: CAPPluginCall) {
        let reason = call.getString("reason") ?? "Unlock Phasor remote workbench"
        let context = LAContext()
        var error: NSError?

        guard context.canEvaluatePolicy(.deviceOwnerAuthentication, error: &error) else {
            call.resolve(["authenticated": true, "biometryType": "none"])
            return
        }

        let biometryLabel: String
        switch context.biometryType {
        case .faceID:
            biometryLabel = "faceID"
        case .touchID:
            biometryLabel = "touchID"
        default:
            biometryLabel = "passcode"
        }

        context.evaluatePolicy(.deviceOwnerAuthentication, localizedReason: reason) { success, _ in
            call.resolve([
                "authenticated": success,
                "biometryType": biometryLabel
            ])
        }
    }

    @objc func getSafeAreaInsets(_ call: CAPPluginCall) {
        DispatchQueue.main.async {
            let insets = self.bridge?.viewController?.view.safeAreaInsets ?? .zero
            call.resolve([
                "top": Double(insets.top),
                "bottom": Double(insets.bottom),
                "left": Double(insets.left),
                "right": Double(insets.right)
            ])
        }
    }

    @objc func setBackgroundKeepAlive(_ call: CAPPluginCall) {
        let enabled = call.getBool("enabled") ?? false
        DispatchQueue.main.async {
            if enabled {
                if self.backgroundTaskId == .invalid {
                    self.backgroundTaskId = UIApplication.shared.beginBackgroundTask(withName: "PhasorReconnect") {
                        UIApplication.shared.endBackgroundTask(self.backgroundTaskId)
                        self.backgroundTaskId = .invalid
                    }
                }
                call.resolve(["active": self.backgroundTaskId != .invalid])
            } else {
                if self.backgroundTaskId != .invalid {
                    UIApplication.shared.endBackgroundTask(self.backgroundTaskId)
                    self.backgroundTaskId = .invalid
                }
                call.resolve(["active": false])
            }
        }
    }
}
