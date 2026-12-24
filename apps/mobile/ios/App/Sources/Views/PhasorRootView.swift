import SwiftUI
import UIKit

struct PhasorRootView: View {
    @Bindable var store: PhasorAppStore
    @State private var activeTab = 0 // 0=任务, 1=助手, 2=主机
    @State private var navPath: [String] = []
    @State private var isKeyboardVisible = false

    private var pendingBadgeCount: Int {
        store.approvals.count + store.questions.count + store.browserOriginApprovals.count
    }

    var body: some View {
        Group {
            if !store.unlocked {
                VStack(spacing: 16) {
                    PhasorLogoView(size: 54)
                    Image(systemName: "faceid")
                        .font(.system(size: 40))
                        .symbolRenderingMode(.hierarchical)
                        .foregroundStyle(PhasorPorcelain.appleBlue)
                    Text("Phasor 已锁定")
                        .font(.title3.bold())
                        .foregroundStyle(PhasorPorcelain.inkPrimary)
                    Button("使用 Face ID / 密码解锁") {
                        store.unlockWithBiometrics()
                    }
                    .buttonStyle(.borderedProminent)
                    .tint(PhasorPorcelain.appleBlue)
                    .clipShape(Capsule())
                }
                .frame(maxWidth: .infinity, maxHeight: .infinity)
                .background(PhasorPorcelain.canvas.ignoresSafeArea())
                .onAppear {
                    store.unlockWithBiometrics()
                }
            } else if store.activeHost == nil {
                HostConnectView(store: store)
            } else {
                NavigationStack(path: $navPath) {
                    ZStack(alignment: .bottom) {
                        VStack(spacing: 0) {
                            if let activity = store.browserActivity, activity.isActive {
                                BrowserActivityHudBanner(
                                    activity: activity,
                                    busy: store.browserBusy,
                                    onStop: {
                                        store.stopBrowserActivity(
                                            taskId: activity.taskId.isEmpty ? nil : activity.taskId
                                        )
                                    }
                                )
                                .padding(.horizontal, 14)
                                .padding(.top, 8)
                            }
                            if let originReq = store.browserOriginApprovals.first {
                                BrowserOriginApprovalCard(
                                    request: originReq,
                                    busy: store.browserBusy,
                                    onDecide: { decision in
                                        store.decideBrowserOriginApproval(
                                            requestId: originReq.requestId,
                                            decision: decision
                                        )
                                    }
                                )
                                .padding(.horizontal, 14)
                                .padding(.top, 8)
                            }
                            Group {
                                switch activeTab {
                                case 0:
                                    TaskListView(store: store)
                                case 1:
                                    BotChatView(store: store, isKeyboardVisible: isKeyboardVisible)
                                default:
                                    HostSettingsView(store: store)
                                }
                            }
                            .frame(maxWidth: .infinity, maxHeight: .infinity)
                        }

                        if !isKeyboardVisible {
                            floatingLiquidGlassTabBar
                                .transition(.move(edge: .bottom).combined(with: .opacity))
                        }
                    }
                    .background(PhasorPorcelain.canvas.ignoresSafeArea())
                    .navigationDestination(for: String.self) { taskId in
                        TaskDetailView(store: store, taskId: taskId)
                            .toolbar(.hidden, for: .navigationBar)
                    }
                }
                .onAppear {
                    syncNavPathFromStore(store.selectedTaskId)
                }
                .onChange(of: store.selectedTaskId) { _, nextTaskId in
                    syncNavPathFromStore(nextTaskId)
                }
                .onChange(of: navPath) { _, path in
                    let top = path.last
                    if store.selectedTaskId != top {
                        store.selectTask(top)
                    }
                }
                .onChange(of: store.requestedTab) { _, nextTab in
                    if let nextTab {
                        activeTab = nextTab
                        if !store.pendingOpenApprovals {
                            store.consumePendingNavigation()
                        }
                    }
                }
            }
        }
        .onReceive(NotificationCenter.default.publisher(for: UIResponder.keyboardWillShowNotification)) { _ in
            withAnimation(.easeOut(duration: 0.18)) {
                isKeyboardVisible = true
            }
        }
        .onReceive(NotificationCenter.default.publisher(for: UIResponder.keyboardWillHideNotification)) { _ in
            withAnimation(.easeOut(duration: 0.18)) {
                isKeyboardVisible = false
            }
        }
    }

    private func syncNavPathFromStore(_ taskId: String?) {
        if let taskId, !taskId.isEmpty {
            if navPath.last != taskId {
                navPath = [taskId]
            }
        } else if !navPath.isEmpty {
            navPath = []
        }
    }

    /// Floating Apple HIG Liquid Glass 3-tab pill navigation bar.
    private var floatingLiquidGlassTabBar: some View {
        HStack(spacing: 4) {
            tabPill(index: 0, title: "任务", symbol: "bubble.left.and.text.bubble.right", badge: pendingBadgeCount)
            tabPill(index: 1, title: "助手", symbol: "sparkles", badge: 0)
            tabPill(index: 2, title: "主机", symbol: "desktopcomputer", badge: 0)
        }
        .padding(6)
        .background(.ultraThinMaterial, in: Capsule())
        .overlay(
            Capsule()
                .stroke(PhasorPorcelain.glassStroke, lineWidth: 1)
        )
        .shadow(color: Color.black.opacity(0.10), radius: 16, x: 0, y: 6)
        .padding(.horizontal, 28)
        .padding(.bottom, 10)
    }

    private func tabPill(index: Int, title: String, symbol: String, badge: Int) -> some View {
        let selected = activeTab == index
        return Button {
            UIImpactFeedbackGenerator(style: .soft).impactOccurred()
            withAnimation(.spring(response: 0.28, dampingFraction: 0.82)) {
                activeTab = index
            }
        } label: {
            HStack(spacing: 6) {
                ZStack(alignment: .topTrailing) {
                    Image(systemName: symbol)
                        .font(.system(size: 16, weight: selected ? .semibold : .medium))
                        .symbolRenderingMode(.hierarchical)
                    if badge > 0 {
                        Text("\(min(badge, 99))")
                            .font(.system(size: 9, weight: .bold))
                            .foregroundStyle(.white)
                            .padding(.horizontal, 4)
                            .padding(.vertical, 1)
                            .background(PhasorPorcelain.amber, in: Capsule())
                            .offset(x: 9, y: -6)
                    }
                }
                Text(title)
                    .font(.system(size: 13, weight: selected ? .semibold : .medium))
            }
            .foregroundStyle(selected ? PhasorPorcelain.appleBlue : PhasorPorcelain.inkSecondary)
            .frame(maxWidth: .infinity)
            .padding(.vertical, 10)
            .background(
                Group {
                    if selected {
                        Capsule().fill(PhasorPorcelain.card.opacity(0.95))
                    } else {
                        Capsule().fill(Color.clear)
                    }
                }
            )
        }
        .buttonStyle(.plain)
    }
}
