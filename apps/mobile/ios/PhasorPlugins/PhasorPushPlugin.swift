import Foundation
import Capacitor
import UserNotifications
import UIKit

@objc(PhasorPushPlugin)
public class PhasorPushPlugin: CAPPlugin, CAPBridgedPlugin {
    public let identifier = "PhasorPushPlugin"
    public let jsName = "PhasorPush"
    public let pluginMethods: [CAPPluginMethod] = [
        CAPPluginMethod(name: "registerPush", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "setBadgeCount", returnType: CAPPluginReturnPromise)
    ]

    private var pendingRegistrationCall: CAPPluginCall?

    public override func load() {
        registerApprovalNotificationCategory()
    }

    private func registerApprovalNotificationCategory() {
        let approveAction = UNNotificationAction(
            identifier: "APPROVE_ACTION",
            title: "Allow Once",
            options: [.authenticationRequired]
        )
        let denyAction = UNNotificationAction(
            identifier: "DENY_ACTION",
            title: "Reject",
            options: [.destructive, .authenticationRequired]
        )
        let approvalCategory = UNNotificationCategory(
            identifier: "PHASOR_APPROVAL",
            actions: [approveAction, denyAction],
            intentIdentifiers: [],
            options: [.customDismissAction]
        )
        UNUserNotificationCenter.current().setNotificationCategories([approvalCategory])
    }

    @objc func registerPush(_ call: CAPPluginCall) {
        let center = UNUserNotificationCenter.current()
        center.requestAuthorization(options: [.alert, .sound, .badge]) { granted, error in
            if let error = error {
                call.reject("Push authorization failed: \(error.localizedDescription)")
                return
            }
            guard granted else {
                call.resolve(["granted": false, "token": ""])
                return
            }
            self.pendingRegistrationCall = call
            DispatchQueue.main.async {
                UIApplication.shared.registerForRemoteNotifications()
            }
        }
    }

    @objc public func didRegisterForRemoteNotifications(deviceToken: Data) {
        let hexToken = deviceToken.map { String(format: "%02.2hhx", $0) }.joined()
        if let call = pendingRegistrationCall {
            pendingRegistrationCall = nil
            call.resolve(["granted": true, "token": hexToken])
        }
        notifyListeners("pushTokenUpdated", data: ["token": hexToken])
    }

    @objc public func handleApprovalNotificationResponse(
        actionIdentifier: String,
        userInfo: [AnyHashable: Any]
    ) {
        let approvalId = userInfo["approvalId"] as? String ?? ""
        let taskId = userInfo["taskId"] as? String ?? ""
        let actionId: String
        switch actionIdentifier {
        case "APPROVE_ACTION":
            actionId = "approve"
        case "DENY_ACTION":
            actionId = "deny"
        default:
            actionId = "open"
        }
        notifyListeners("pushAction", data: [
            "actionId": actionId,
            "approvalId": approvalId,
            "taskId": taskId
        ])
    }

    @objc func setBadgeCount(_ call: CAPPluginCall) {
        let count = max(0, call.getInt("count") ?? 0)
        DispatchQueue.main.async {
            if #available(iOS 16.0, *) {
                UNUserNotificationCenter.current().setBadgeCount(count)
            } else {
                UIApplication.shared.applicationIconBadgeNumber = count
            }
            call.resolve(["ok": true, "count": count])
        }
    }
}
