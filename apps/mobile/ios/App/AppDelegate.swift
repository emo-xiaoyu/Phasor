import UIKit
import UserNotifications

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
}
