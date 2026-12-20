import UIKit
import UserNotifications

extension Notification.Name {
    static let phasorApprovalNotificationAction = Notification.Name("PhasorNotificationApprovalAction")
}

final class AppDelegate: NSObject, UIApplicationDelegate, UNUserNotificationCenterDelegate {
    func application(
        _ application: UIApplication,
        didFinishLaunchingWithOptions launchOptions: [UIApplication.LaunchOptionsKey: Any]? = nil
    ) -> Bool {
        UNUserNotificationCenter.current().delegate = self
        registerApprovalNotificationCategories()
        return true
    }

    private func registerApprovalNotificationCategories() {
        let approve = UNNotificationAction(
            identifier: "PHASOR_APPROVE",
            title: "允许执行",
            options: [.authenticationRequired]
        )
        let deny = UNNotificationAction(
            identifier: "PHASOR_DENY",
            title: "拒绝",
            options: [.destructive]
        )
        let approvalCategory = UNNotificationCategory(
            identifier: "PHASOR_APPROVAL",
            actions: [approve, deny],
            intentIdentifiers: [],
            options: []
        )
        UNUserNotificationCenter.current().setNotificationCategories([approvalCategory])
    }

    func userNotificationCenter(
        _ center: UNUserNotificationCenter,
        willPresent notification: UNNotification,
        withCompletionHandler completionHandler: @escaping (UNNotificationPresentationOptions) -> Void
    ) {
        completionHandler([.banner, .sound, .badge])
    }

    func userNotificationCenter(
        _ center: UNUserNotificationCenter,
        didReceive response: UNNotificationResponse,
        withCompletionHandler completionHandler: @escaping () -> Void
    ) {
        let userInfo = response.notification.request.content.userInfo
        let approvalId = (userInfo["approvalId"] as? String) ?? ""

        switch response.actionIdentifier {
        case "PHASOR_APPROVE":
            if !approvalId.isEmpty {
                NotificationCenter.default.post(
                    name: .phasorApprovalNotificationAction,
                    object: nil,
                    userInfo: ["approvalId": approvalId, "decision": "allow_once"]
                )
            }
        case "PHASOR_DENY":
            if !approvalId.isEmpty {
                NotificationCenter.default.post(
                    name: .phasorApprovalNotificationAction,
                    object: nil,
                    userInfo: ["approvalId": approvalId, "decision": "reject"]
                )
            }
        default:
            if let deepLink = userInfo["deepLink"] as? String, let url = URL(string: deepLink) {
                DispatchQueue.main.async {
                    UIApplication.shared.open(url)
                }
            }
        }
        completionHandler()
    }
}
