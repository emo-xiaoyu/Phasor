import SwiftUI
import UIKit

struct ApprovalsInboxView: View {
    @Bindable var store: PhasorAppStore

    var body: some View {
        NavigationStack {
            ScrollView {
                if store.approvals.isEmpty && store.questions.isEmpty {
                    VStack(spacing: 8) {
                        Image(systemName: "checkmark.shield")
                            .font(.largeTitle)
                            .foregroundStyle(PhasorPorcelain.emerald)
                        Text("当前没有待审批权限或提问")
                            .font(.footnote)
                            .foregroundStyle(PhasorPorcelain.inkMuted)
                    }
                    .padding(.top, 80)
                } else {
                    LazyVStack(spacing: 12) {
                        ForEach(store.approvals) { req in
                            ApprovalBannerCard(approval: req) { decision in
                                store.resolveApproval(id: req.id, decision: decision)
                            }
                        }
                        ForEach(store.questions) { q in
                            QuestionBannerCard(request: q) { answers, cancelled in
                                store.answerQuestion(id: q.id, answers: answers, cancelled: cancelled)
                            }
                        }
                    }
                    .padding(16)
                }
            }
            .background(PhasorPorcelain.canvas.ignoresSafeArea())
            .navigationTitle("待处理审批")
            .navigationBarTitleDisplayMode(.inline)
        }
    }
}

struct BotChatView: View {
    @Bindable var store: PhasorAppStore
    @State private var draft = ""

    var body: some View {
        NavigationStack {
            VStack(spacing: 0) {
                ScrollView {
                    LazyVStack(spacing: 10) {
                        ForEach(store.botState.messages) { msg in
                            let isUser = msg.role == "user"
                            HStack {
                                if isUser { Spacer(minLength: 48) }
                                Text(msg.content)
                                    .font(.subheadline)
                                    .foregroundStyle(isUser ? .white : PhasorPorcelain.inkPrimary)
                                    .padding(12)
                                    .background(isUser ? PhasorPorcelain.inkPrimary : PhasorPorcelain.card)
                                    .overlay(
                                        RoundedRectangle(cornerRadius: 16)
                                            .stroke(isUser ? Color.clear : PhasorPorcelain.hairline, lineWidth: 1)
                                    )
                                    .clipShape(RoundedRectangle(cornerRadius: 16))
                                if !isUser { Spacer(minLength: 48) }
                            }
                        }
                    }
                    .padding(14)
                }

                HStack(alignment: .bottom, spacing: 8) {
                    TextField("让桌面端 Bot 巡检、建卡或汇总进度...", text: $draft, axis: .vertical)
                        .lineLimit(1...3)
                        .padding(.horizontal, 12)
                        .padding(.vertical, 10)
                        .background(PhasorPorcelain.canvas)
                        .clipShape(RoundedRectangle(cornerRadius: 16))

                    if store.botState.status?.busy == true {
                        Button {
                            store.cancelBot()
                        } label: {
                            Image(systemName: "stop.fill")
                                .foregroundStyle(.white)
                                .frame(width: 40, height: 40)
                                .background(PhasorPorcelain.rose)
                                .clipShape(Circle())
                        }
                    } else {
                        Button {
                            let clean = draft.trimmingCharacters(in: .whitespacesAndNewlines)
                            guard !clean.isEmpty else { return }
                            draft = ""
                            store.sendBotMessage(clean)
                        } label: {
                            Image(systemName: "arrow.up")
                                .font(.subheadline.weight(.bold))
                                .foregroundStyle(.white)
                                .frame(width: 40, height: 40)
                                .background(draft.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty ? PhasorPorcelain.inkMuted : PhasorPorcelain.inkPrimary)
                                .clipShape(Circle())
                        }
                        .disabled(store.sendingBot || draft.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty)
                    }
                }
                .padding(.horizontal, 12)
                .padding(.vertical, 10)
                .padding(.bottom, 74)
                .background(PhasorPorcelain.card)
                .overlay(alignment: .top) { Divider() }
            }
            .background(PhasorPorcelain.canvas.ignoresSafeArea())
            .navigationTitle("Phasor Bot")
            .navigationBarTitleDisplayMode(.inline)
        }
    }
}

struct HostSettingsView: View {
    @Bindable var store: PhasorAppStore
    @Environment(\.openURL) private var openURL
    @State private var showAddHost = false
    @State private var copiedAltStoreSource = false

    var body: some View {
        NavigationStack {
            List {
                if let active = store.activeHost {
                    Section("当前连接的桌面端") {
                        VStack(alignment: .leading, spacing: 4) {
                            Text(active.name)
                                .font(.headline)
                            Text(active.baseUrl)
                                .font(.caption.monospaced())
                                .foregroundStyle(PhasorPorcelain.sky)
                            Text("连接状态：\(store.connectionState.rawValue) · 运行中任务：\(store.hostHealth?.activeRunsCount ?? 0)")
                                .font(.caption)
                                .foregroundStyle(PhasorPorcelain.inkSecondary)
                        }
                        .padding(.vertical, 4)
                    }
                }

                Section("安全") {
                    Toggle(
                        "Face ID / 面容应用锁",
                        isOn: Binding(
                            get: { store.biometricLockEnabled },
                            set: { store.setBiometricLock($0) }
                        )
                    )
                }

                Section("应用版本与更新") {
                    HStack {
                        VStack(alignment: .leading, spacing: 3) {
                            Text("当前版本 v\(AppUpdateChecker.currentAppVersion)")
                                .font(.subheadline.weight(.semibold))
                                .foregroundStyle(PhasorPorcelain.inkPrimary)
                            Text(store.updateStatusMessage ?? "检查 GitHub Releases 最新版本")
                                .font(.caption)
                                .foregroundStyle(store.availableUpdate != nil ? PhasorPorcelain.appleBlue : PhasorPorcelain.inkSecondary)
                        }
                        Spacer()
                        if let update = store.availableUpdate, let url = URL(string: update.releaseUrl) {
                            Button("前往 v\(update.version)") {
                                openURL(url)
                            }
                            .buttonStyle(.borderedProminent)
                            .tint(PhasorPorcelain.appleBlue)
                            .controlSize(.small)
                        } else {
                            Button(store.checkingUpdate ? "检查中..." : "检查更新") {
                                store.checkForUpdates(manual: true)
                            }
                            .buttonStyle(.bordered)
                            .controlSize(.small)
                            .disabled(store.checkingUpdate)
                        }
                    }

                    Button {
                        UIPasteboard.general.string = AppUpdateChecker.altStoreSourceURL
                        copiedAltStoreSource = true
                    } label: {
                        HStack {
                            Image(systemName: copiedAltStoreSource ? "checkmark.circle.fill" : "doc.on.doc")
                                .foregroundStyle(copiedAltStoreSource ? PhasorPorcelain.emerald : PhasorPorcelain.appleBlue)
                            Text(copiedAltStoreSource ? "已复制 AltStore / SideStore 自动更新源地址" : "复制 AltStore / SideStore 自动更新源")
                                .font(.caption)
                                .foregroundStyle(PhasorPorcelain.inkPrimary)
                        }
                    }
                }

                Section("已保存桌面主机") {
                    ForEach(store.hosts) { host in
                        HStack {
                            Button {
                                store.selectHost(host)
                            } label: {
                                HStack {
                                    Image(systemName: host.id == store.activeHost?.id ? "checkmark.circle.fill" : "desktopcomputer")
                                        .foregroundStyle(host.id == store.activeHost?.id ? PhasorPorcelain.sky : PhasorPorcelain.inkMuted)
                                    VStack(alignment: .leading, spacing: 2) {
                                        Text(host.name)
                                            .foregroundStyle(PhasorPorcelain.inkPrimary)
                                        Text(host.baseUrl)
                                            .font(.caption2.monospaced())
                                            .foregroundStyle(PhasorPorcelain.inkSecondary)
                                            .lineLimit(1)
                                    }
                                }
                            }
                            Spacer()
                        }
                    }
                    .onDelete { offsets in
                        for idx in offsets {
                            let host = store.hosts[idx]
                            store.removeHost(id: host.id)
                        }
                    }
                }
            }
            .navigationTitle("桌面主机与安全")
            .navigationBarTitleDisplayMode(.inline)
            .safeAreaInset(edge: .bottom) {
                Color.clear.frame(height: 74)
            }
            .toolbar {
                ToolbarItem(placement: .topBarTrailing) {
                    Button {
                        showAddHost = true
                    } label: {
                        Label("添加主机", systemImage: "plus")
                    }
                }
            }
            .sheet(isPresented: $showAddHost) {
                HostConnectView(store: store) {
                    showAddHost = false
                }
            }
        }
    }
}

struct AppUpdateDetailSheet: View {
    @Environment(\.dismiss) private var dismiss
    @Environment(\.openURL) private var openURL
    let update: AppUpdateInfo
    @State private var copiedSource = false

    var body: some View {
        NavigationStack {
            ScrollView {
                VStack(alignment: .leading, spacing: 14) {
                    HStack(spacing: 12) {
                        PhasorLogoView(size: 44)
                        VStack(alignment: .leading, spacing: 3) {
                            Text("Phasor v\(update.version)")
                                .font(.title3.bold())
                                .foregroundStyle(PhasorPorcelain.inkPrimary)
                            Text("当前版本 v\(AppUpdateChecker.currentAppVersion)")
                                .font(.caption)
                                .foregroundStyle(PhasorPorcelain.inkSecondary)
                        }
                    }

                    VStack(alignment: .leading, spacing: 6) {
                        Text("更新内容")
                            .font(.caption.weight(.semibold))
                            .foregroundStyle(PhasorPorcelain.inkSecondary)
                        Text(update.releaseNotes)
                            .font(.footnote)
                            .foregroundStyle(PhasorPorcelain.inkPrimary)
                            .frame(maxWidth: .infinity, alignment: .leading)
                    }
                    .padding(14)
                    .background(PhasorPorcelain.canvas, in: RoundedRectangle(cornerRadius: 14, style: .continuous))

                    if let url = URL(string: update.releaseUrl) {
                        Button {
                            openURL(url)
                        } label: {
                            Label("前往下载 / 更新页面", systemImage: "arrow.up.right.square")
                                .font(.subheadline.weight(.semibold))
                                .frame(maxWidth: .infinity)
                                .padding(.vertical, 12)
                        }
                        .buttonStyle(.borderedProminent)
                        .tint(PhasorPorcelain.appleBlue)
                    }

                    Button {
                        UIPasteboard.general.string = AppUpdateChecker.altStoreSourceURL
                        copiedSource = true
                    } label: {
                        Label(
                            copiedSource ? "已复制 AltStore / SideStore 源地址" : "复制 AltStore / SideStore 自动更新源",
                            systemImage: copiedSource ? "checkmark.circle.fill" : "link"
                        )
                        .font(.footnote.weight(.medium))
                        .frame(maxWidth: .infinity)
                        .padding(.vertical, 10)
                    }
                    .buttonStyle(.bordered)
                }
                .padding(18)
            }
            .background(PhasorPorcelain.card.ignoresSafeArea())
            .navigationTitle("发现新版本")
            .navigationBarTitleDisplayMode(.inline)
            .toolbar {
                ToolbarItem(placement: .confirmationAction) {
                    Button("稍后") { dismiss() }
                }
            }
        }
        .presentationDetents([.medium, .large])
        .presentationDragIndicator(.visible)
    }
}
