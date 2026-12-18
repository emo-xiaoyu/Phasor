import SwiftUI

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
    @State private var showAddHost = false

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
