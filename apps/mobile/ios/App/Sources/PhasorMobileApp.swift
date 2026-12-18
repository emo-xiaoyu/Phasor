import SwiftUI

@main
struct PhasorMobileApp: App {
    @UIApplicationDelegateAdaptor(AppDelegate.self) private var appDelegate
    @Environment(\.scenePhase) private var scenePhase
    @State private var store = PhasorAppStore()

    var body: some Scene {
        WindowGroup {
            PhasorRootView(store: store)
                .onOpenURL { url in
                    store.handleIncomingURL(url)
                }
                .onChange(of: scenePhase) { _, phase in
                    if phase == .active {
                        store.onForeground()
                    }
                }
        }
    }
}
