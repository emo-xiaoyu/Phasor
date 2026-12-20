import SwiftUI
import UIKit

struct TaskListView: View {
    @Bindable var store: PhasorAppStore
    @State private var statusFilter = "all"
    @State private var searchText = ""
    @State private var showCreateSheet = false
    @State private var showApprovalsSheet = false
    @State private var showUpdateSheet = false

    private var pendingCount: Int {
        store.approvals.count + store.questions.count
    }

    private var pendingTaskIds: Set<String> {
        Set(store.approvals.map(\.taskId) + store.questions.map(\.taskId))
    }

    private var rootTasks: [TaskItem] {
        store.tasks.filter { ($0.parentTaskId ?? "").isEmpty }
    }

    private var subTopicCounts: [String: Int] {
        var counts: [String: Int] = [:]
        for task in store.tasks {
            if let pid = task.parentTaskId, !pid.isEmpty {
                counts[pid, default: 0] += 1
            }
        }
        return counts
    }

    private var recentRepos: [String] {
        var seen = Set<String>()
        var result: [String] = []
        for t in store.tasks {
            let repo = (t.repoPath ?? "").trimmingCharacters(in: .whitespacesAndNewlines)
            if !repo.isEmpty && seen.insert(repo).inserted {
                result.append(repo)
            }
        }
        return Array(result.prefix(5))
    }

    private var filteredTasks: [TaskItem] {
        let q = searchText.trimmingCharacters(in: .whitespacesAndNewlines).lowercased()
        return rootTasks.filter { task in
            let matchesFilter: Bool = {
                switch statusFilter {
                case "running": return task.status == "running"
                case "pending": return pendingTaskIds.contains(task.id) || task.status == "review"
                case "done": return task.status == "done"
                default: return true
                }
            }()
            let matchesSearch = q.isEmpty
                || task.title.lowercased().contains(q)
                || (task.repoPath ?? "").lowercased().contains(q)
                || (task.branchName ?? "").lowercased().contains(q)
                || task.activeAgentId.lowercased().contains(q)
            return matchesFilter && matchesSearch
        }
    }

    var body: some View {
        ScrollView {
                LazyVStack(spacing: 12) {
                    // Single-row Apple HIG Porcelain Header
                    HStack(spacing: 10) {
                        PhasorLogoView(size: 30)
                        Text("Phasor")
                            .font(.system(size: 26, weight: .bold, design: .rounded))
                            .foregroundStyle(PhasorPorcelain.inkPrimary)

                        Spacer()

                        // Desktop Host Live Pill
                        HStack(spacing: 5) {
                            Circle()
                                .fill(connectionColor)
                                .frame(width: 7, height: 7)
                            Text(hostPillText)
                                .font(.caption.weight(.semibold))
                                .foregroundStyle(PhasorPorcelain.inkPrimary)
                                .lineLimit(1)
                        }
                        .padding(.horizontal, 10)
                        .padding(.vertical, 6)
                        .background(PhasorPorcelain.card, in: Capsule())
                        .overlay(Capsule().stroke(PhasorPorcelain.hairline, lineWidth: 0.8))

                        Button {
                            showCreateSheet = true
                        } label: {
                            Image(systemName: "plus")
                                .font(.system(size: 15, weight: .bold))
                                .foregroundStyle(.white)
                                .frame(width: 32, height: 32)
                                .background(PhasorPorcelain.appleBlue, in: Circle())
                        }
                    }
                    .padding(.top, 6)

                    // Sleek Search Pill
                    HStack(spacing: 8) {
                        Image(systemName: "magnifyingglass")
                            .font(.subheadline)
                            .foregroundStyle(PhasorPorcelain.inkMuted)
                        TextField("搜索任务、仓库或分支...", text: $searchText)
                            .font(.subheadline)
                            .textInputAutocapitalization(.never)
                        if !searchText.isEmpty {
                            Button {
                                searchText = ""
                            } label: {
                                Image(systemName: "xmark.circle.fill")
                                    .foregroundStyle(PhasorPorcelain.inkMuted)
                            }
                        }
                    }
                    .padding(.horizontal, 12)
                    .padding(.vertical, 9)
                    .background(PhasorPorcelain.surfaceMuted, in: RoundedRectangle(cornerRadius: 14, style: .continuous))

                    // In-App Release Update Banner
                    if let update = store.availableUpdate, !store.updateBannerDismissed {
                        HStack(spacing: 10) {
                            Image(systemName: "arrow.down.app.fill")
                                .font(.system(size: 16, weight: .semibold))
                                .symbolRenderingMode(.hierarchical)
                                .foregroundStyle(PhasorPorcelain.appleBlue)
                                .frame(width: 30, height: 30)
                                .background(PhasorPorcelain.appleBlueSoft, in: RoundedRectangle(cornerRadius: 8, style: .continuous))

                            VStack(alignment: .leading, spacing: 2) {
                                Text("发现新版 Phasor v\(update.version)")
                                    .font(.footnote.weight(.semibold))
                                    .foregroundStyle(PhasorPorcelain.inkPrimary)
                                Text("轻触查看更新说明并一键前往更新")
                                    .font(.caption2)
                                    .foregroundStyle(PhasorPorcelain.inkSecondary)
                            }

                            Spacer()

                            Button("查看") {
                                showUpdateSheet = true
                            }
                            .font(.caption.weight(.semibold))
                            .foregroundStyle(.white)
                            .padding(.horizontal, 11)
                            .padding(.vertical, 6)
                            .background(PhasorPorcelain.appleBlue, in: Capsule())

                            Button {
                                store.dismissUpdateBanner()
                            } label: {
                                Image(systemName: "xmark")
                                    .font(.caption2.weight(.semibold))
                                    .foregroundStyle(PhasorPorcelain.inkMuted)
                            }
                        }
                        .padding(.horizontal, 13)
                        .padding(.vertical, 10)
                        .background(PhasorPorcelain.card, in: RoundedRectangle(cornerRadius: 16, style: .continuous))
                        .overlay(
                            RoundedRectangle(cornerRadius: 16, style: .continuous)
                                .stroke(PhasorPorcelain.appleBlue.opacity(0.28), lineWidth: 1)
                        )
                    }

                    // Pending Approvals Banner
                    if pendingCount > 0 {
                        Button {
                            showApprovalsSheet = true
                        } label: {
                            HStack(spacing: 10) {
                                ProcessTraceBadge(kind: .approval, boxSize: 30)
                                VStack(alignment: .leading, spacing: 2) {
                                    Text("\(pendingCount) 项待确认审批或提问")
                                        .font(.footnote.weight(.semibold))
                                        .foregroundStyle(PhasorPorcelain.amber)
                                    Text("轻触在手机端批复桌面 Agent 权限")
                                        .font(.caption2)
                                        .foregroundStyle(PhasorPorcelain.inkSecondary)
                                }
                                Spacer()
                                Image(systemName: "chevron.right")
                                    .font(.caption.weight(.semibold))
                                    .foregroundStyle(PhasorPorcelain.amber)
                            }
                            .padding(.horizontal, 13)
                            .padding(.vertical, 10)
                            .background(PhasorPorcelain.amberSoft, in: RoundedRectangle(cornerRadius: 16, style: .continuous))
                            .overlay(
                                RoundedRectangle(cornerRadius: 16, style: .continuous)
                                    .stroke(PhasorPorcelain.amber.opacity(0.28), lineWidth: 1)
                            )
                        }
                        .buttonStyle(.plain)
                    }

                    // Filter Pills
                    ScrollView(.horizontal, showsIndicators: false) {
                        let runningCount = rootTasks.filter { $0.status == "running" }.count
                        HStack(spacing: 8) {
                            filterChip(key: "all", label: "全部 (\(rootTasks.count))")
                            filterChip(key: "running", label: runningCount > 0 ? "运行中 (\(runningCount))" : "运行中")
                            filterChip(key: "pending", label: pendingCount > 0 ? "待处理 (\(pendingCount))" : "待处理")
                            filterChip(key: "done", label: "已完成")
                        }
                    }

                    // Task Cards
                    if store.loadingTasks && rootTasks.isEmpty {
                        ProgressView("正在同步桌面任务...")
                            .padding(.top, 60)
                    } else if filteredTasks.isEmpty {
                        VStack(spacing: 10) {
                            Text(searchText.isEmpty ? "当前筛选下暂无任务" : "未找到匹配的任务会话")
                                .font(.subheadline)
                                .foregroundStyle(PhasorPorcelain.inkMuted)
                            Button {
                                showCreateSheet = true
                            } label: {
                                Label("3 秒新建桌面任务", systemImage: "plus")
                                    .font(.footnote.weight(.semibold))
                                    .padding(.horizontal, 14)
                                    .padding(.vertical, 8)
                                    .background(PhasorPorcelain.appleBlueSoft, in: Capsule())
                                    .foregroundStyle(PhasorPorcelain.appleBlue)
                            }
                        }
                        .padding(.top, 60)
                    } else {
                        ForEach(filteredTasks) { task in
                            Button {
                                store.selectTask(task.id)
                            } label: {
                                porcelainTaskCard(task)
                            }
                            .buttonStyle(.plain)
                            .contextMenu {
                                Button {
                                    store.selectTask(task.id)
                                } label: {
                                    Label("打开任务会话", systemImage: "bubble.left.and.text.bubble.right")
                                }
                                if task.status != "done" {
                                    Button {
                                        store.updateTaskSettings(taskId: task.id, activeAgentId: nil)
                                        Task {
                                            if let host = store.activeHost {
                                                _ = try? await store.api.updateTaskSettings(
                                                    baseUrl: host.baseUrl,
                                                    token: store.activeToken(),
                                                    taskId: task.id,
                                                    input: UpdateTaskSettingsRequest(status: "done")
                                                )
                                                await store.refreshWorkspace()
                                            }
                                        }
                                    } label: {
                                        Label("标记为已完成", systemImage: "checkmark.circle")
                                    }
                                }
                                if let repo = task.repoPath, !repo.isEmpty {
                                    Button {
                                        UIPasteboard.general.string = repo
                                    } label: {
                                        Label("复制仓库路径", systemImage: "doc.on.doc")
                                    }
                                }
                            }
                        }
                    }
                }
                .padding(.horizontal, 16)
                .padding(.bottom, 92)
            }
            .refreshable {
                await store.refreshWorkspace()
            }
            .background(PhasorPorcelain.canvas.ignoresSafeArea())
            .toolbar(.hidden, for: .navigationBar)
            .sheet(isPresented: $showCreateSheet) {
                QuickCreateTaskSheet(store: store, recentRepos: recentRepos)
            }
            .sheet(isPresented: $showApprovalsSheet) {
                ApprovalsInboxView(store: store)
            }
            .sheet(isPresented: $showUpdateSheet) {
                if let update = store.availableUpdate {
                    AppUpdateDetailSheet(update: update)
                }
            }
            .onChange(of: store.pendingOpenApprovals) { _, shouldOpen in
                if shouldOpen {
                    showApprovalsSheet = true
                    store.consumePendingNavigation()
                }
            }
            .onAppear {
                if store.pendingOpenApprovals {
                    showApprovalsSheet = true
                    store.consumePendingNavigation()
                }
            }
    }

    private var connectionColor: Color {
        switch store.connectionState {
        case .connected: return PhasorPorcelain.emerald
        case .connecting, .reconnecting: return PhasorPorcelain.amber
        case .disconnected: return PhasorPorcelain.rose
        }
    }

    private var hostPillText: String {
        switch store.connectionState {
        case .connected: return String((store.activeHost?.name ?? "桌面在线").prefix(14))
        case .connecting: return "连接中"
        case .reconnecting: return "重连中"
        case .disconnected: return "离线"
        }
    }

    private func filterChip(key: String, label: String) -> some View {
        let selected = statusFilter == key
        return Button {
            statusFilter = key
        } label: {
            Text(label)
                .font(.caption.weight(.semibold))
                .padding(.horizontal, 13)
                .padding(.vertical, 7)
                .background(selected ? PhasorPorcelain.appleBlue : PhasorPorcelain.card, in: Capsule())
                .foregroundStyle(selected ? .white : PhasorPorcelain.inkSecondary)
                .overlay(Capsule().stroke(PhasorPorcelain.hairline, lineWidth: selected ? 0 : 0.8))
        }
        .buttonStyle(.plain)
    }

    private func porcelainTaskCard(_ task: TaskItem) -> some View {
        let hasPending = pendingTaskIds.contains(task.id)
        let subCount = subTopicCounts[task.id] ?? 0
        let changedCount = store.diffByTask[task.id]?.changedFiles.count ?? 0
        let modelShort = PhasorBrandResolver.shortModelLabel(task.activeModel)
        let repoName = (task.repoPath ?? "")
            .trimmingCharacters(in: CharacterSet(charactersIn: "/\\"))
            .split(whereSeparator: { $0 == "/" || $0 == "\\" })
            .last
            .map(String.init) ?? ""

        return VStack(alignment: .leading, spacing: 10) {
            HStack(spacing: 10) {
                AgentBrandIconView(agentId: task.activeAgentId, size: 20)
                    .frame(width: 34, height: 34)
                    .background(PhasorPorcelain.surfaceMuted, in: RoundedRectangle(cornerRadius: 10, style: .continuous))

                VStack(alignment: .leading, spacing: 2) {
                    Text(task.title)
                        .font(.subheadline.weight(.semibold))
                        .foregroundStyle(PhasorPorcelain.inkPrimary)
                        .lineLimit(1)

                    HStack(spacing: 5) {
                        Text(PhasorBrandResolver.displayName(for: task.activeAgentId))
                            .font(.caption)
                            .foregroundStyle(PhasorPorcelain.inkSecondary)
                        if !modelShort.isEmpty {
                            Text("·").foregroundStyle(PhasorPorcelain.inkMuted)
                            ModelBrandIconView(modelName: task.activeModel, fallbackAgentId: task.activeAgentId, size: 11)
                            Text(modelShort)
                                .font(.caption2.monospaced())
                                .foregroundStyle(PhasorPorcelain.inkMuted)
                                .lineLimit(1)
                        }
                    }
                }

                Spacer(minLength: 6)

                statusBadge(task.status, hasPending: hasPending)
            }

            HStack(spacing: 8) {
                let loc = [repoName, task.branchName ?? ""].filter { !$0.isEmpty }.joined(separator: " · ")
                if !loc.isEmpty {
                    Text(loc)
                        .font(.caption2.monospaced())
                        .foregroundStyle(PhasorPorcelain.inkMuted)
                        .lineLimit(1)
                }
                Spacer()
                if subCount > 0 {
                    HStack(spacing: 3) {
                        Image(systemName: "arrow.triangle.branch")
                            .font(.system(size: 10, weight: .semibold))
                        Text("\(subCount) 协作")
                            .font(.caption2.weight(.semibold))
                    }
                    .foregroundStyle(PhasorPorcelain.appleBlue)
                    .padding(.horizontal, 8)
                    .padding(.vertical, 3)
                    .background(PhasorPorcelain.appleBlueSoft, in: Capsule())
                }
                if changedCount > 0 {
                    Text("+\(changedCount) 文件")
                        .font(.caption2.monospaced().weight(.semibold))
                        .foregroundStyle(PhasorPorcelain.emerald)
                        .padding(.horizontal, 8)
                        .padding(.vertical, 3)
                        .background(PhasorPorcelain.emeraldSoft, in: Capsule())
                }
            }
        }
        .padding(14)
        .background(PhasorPorcelain.card, in: RoundedRectangle(cornerRadius: 18, style: .continuous))
        .overlay(
            RoundedRectangle(cornerRadius: 18, style: .continuous)
                .stroke(PhasorPorcelain.hairline, lineWidth: 0.8)
        )
    }

    private func statusBadge(_ status: String, hasPending: Bool) -> some View {
        let (bg, fg, label, pulse): (Color, Color, String, Bool) = {
            if hasPending { return (PhasorPorcelain.amberSoft, PhasorPorcelain.amber, "待审批", true) }
            switch status {
            case "running": return (PhasorPorcelain.appleBlueSoft, PhasorPorcelain.appleBlue, "运行中", true)
            case "review": return (PhasorPorcelain.amberSoft, PhasorPorcelain.amber, "待验收", false)
            case "done": return (PhasorPorcelain.emeraldSoft, PhasorPorcelain.emerald, "已完成", false)
            case "blocked": return (PhasorPorcelain.roseSoft, PhasorPorcelain.rose, "阻塞", false)
            default: return (PhasorPorcelain.surfaceMuted, PhasorPorcelain.inkSecondary, "待开始", false)
            }
        }()
        return HStack(spacing: 4) {
            if pulse {
                Circle().fill(fg).frame(width: 6, height: 6)
            }
            Text(label)
                .font(.caption2.weight(.semibold))
                .foregroundStyle(fg)
        }
        .padding(.horizontal, 9)
        .padding(.vertical, 4)
        .background(bg, in: Capsule())
    }
}

private struct QuickCreateTaskSheet: View {
    @Environment(\.dismiss) private var dismiss
    @Bindable var store: PhasorAppStore
    let recentRepos: [String]

    @State private var title = ""
    @State private var prompt = ""
    @State private var repoPath = ""
    @State private var agentId = "antigravity"
    @State private var description = ""
    @State private var useWorktree = true
    @State private var showAdvanced = false

    private var availableAgents: [AgentDetection] {
        let live = store.agents.filter(\.available)
        if !live.isEmpty { return live }
        return [
            AgentDetection(id: "antigravity", label: "Antigravity", available: true, defaultModel: nil, models: nil, authStatus: nil),
            AgentDetection(id: "claude", label: "Claude Code", available: true, defaultModel: nil, models: nil, authStatus: nil),
            AgentDetection(id: "codex", label: "Codex", available: true, defaultModel: nil, models: nil, authStatus: nil),
            AgentDetection(id: "gemini", label: "Gemini", available: true, defaultModel: nil, models: nil, authStatus: nil)
        ]
    }

    var body: some View {
        NavigationStack {
            ScrollView {
                VStack(alignment: .leading, spacing: 16) {
                    VStack(alignment: .leading, spacing: 6) {
                        Text("任务标题")
                            .font(.caption.weight(.semibold))
                            .foregroundStyle(PhasorPorcelain.inkSecondary)
                        TextField("例如：优化移动端会话列表性能", text: $title)
                            .padding(12)
                            .background(PhasorPorcelain.surfaceMuted, in: RoundedRectangle(cornerRadius: 12, style: .continuous))
                    }

                    VStack(alignment: .leading, spacing: 6) {
                        Text("首轮指令（可选）")
                            .font(.caption.weight(.semibold))
                            .foregroundStyle(PhasorPorcelain.inkSecondary)
                        TextField("填写后立即在桌面端执行...", text: $prompt, axis: .vertical)
                            .lineLimit(2...4)
                            .padding(12)
                            .background(PhasorPorcelain.surfaceMuted, in: RoundedRectangle(cornerRadius: 12, style: .continuous))
                    }

                    VStack(alignment: .leading, spacing: 8) {
                        Text("桌面代码仓库")
                            .font(.caption.weight(.semibold))
                            .foregroundStyle(PhasorPorcelain.inkSecondary)
                        if !recentRepos.isEmpty {
                            ScrollView(.horizontal, showsIndicators: false) {
                                HStack(spacing: 8) {
                                    ForEach(recentRepos, id: \.self) { repo in
                                        let short = repo.trimmingCharacters(in: CharacterSet(charactersIn: "/\\"))
                                            .split(whereSeparator: { $0 == "/" || $0 == "\\" })
                                            .last.map(String.init) ?? repo
                                        let active = repoPath == repo
                                        Button {
                                            repoPath = repo
                                        } label: {
                                            Text(short)
                                                .font(.caption.weight(.medium))
                                                .padding(.horizontal, 12)
                                                .padding(.vertical, 6)
                                                .background(active ? PhasorPorcelain.appleBlueSoft : PhasorPorcelain.surfaceMuted, in: Capsule())
                                                .foregroundStyle(active ? PhasorPorcelain.appleBlue : PhasorPorcelain.inkSecondary)
                                        }
                                        .buttonStyle(.plain)
                                    }
                                }
                            }
                        }
                        TextField("桌面端仓库路径", text: $repoPath)
                            .textInputAutocapitalization(.never)
                            .autocorrectionDisabled()
                            .padding(12)
                            .background(PhasorPorcelain.surfaceMuted, in: RoundedRectangle(cornerRadius: 12, style: .continuous))
                    }

                    VStack(alignment: .leading, spacing: 8) {
                        Text("主力 Agent")
                            .font(.caption.weight(.semibold))
                            .foregroundStyle(PhasorPorcelain.inkSecondary)
                        ScrollView(.horizontal, showsIndicators: false) {
                            HStack(spacing: 8) {
                                ForEach(availableAgents) { agent in
                                    let active = agentId == agent.id
                                    Button {
                                        agentId = agent.id
                                    } label: {
                                        HStack(spacing: 7) {
                                            AgentBrandIconView(agentId: agent.id, size: 18)
                                            Text(PhasorBrandResolver.displayName(for: agent.id))
                                                .font(.caption.weight(.semibold))
                                                .foregroundStyle(active ? PhasorPorcelain.appleBlue : PhasorPorcelain.inkPrimary)
                                        }
                                        .padding(.horizontal, 12)
                                        .padding(.vertical, 9)
                                        .background(active ? PhasorPorcelain.appleBlueSoft : PhasorPorcelain.surfaceMuted, in: RoundedRectangle(cornerRadius: 12, style: .continuous))
                                        .overlay(
                                            RoundedRectangle(cornerRadius: 12, style: .continuous)
                                                .stroke(active ? PhasorPorcelain.appleBlue : .clear, lineWidth: 1.2)
                                        )
                                    }
                                    .buttonStyle(.plain)
                                }
                            }
                        }
                    }

                    DisclosureGroup("高级设置（描述 · Git Worktree）", isExpanded: $showAdvanced) {
                        VStack(alignment: .leading, spacing: 12) {
                            TextField("任务背景说明（可选）", text: $description, axis: .vertical)
                                .lineLimit(2...3)
                                .padding(10)
                                .background(PhasorPorcelain.surfaceMuted, in: RoundedRectangle(cornerRadius: 10, style: .continuous))
                            Toggle("启用独立 Git Worktree 隔离", isOn: $useWorktree)
                                .font(.subheadline)
                        }
                        .padding(.top, 8)
                    }
                    .font(.caption.weight(.semibold))
                    .foregroundStyle(PhasorPorcelain.inkSecondary)
                    .padding(12)
                    .background(PhasorPorcelain.canvas, in: RoundedRectangle(cornerRadius: 14, style: .continuous))
                }
                .padding(18)
            }
            .background(PhasorPorcelain.card.ignoresSafeArea())
            .navigationTitle("新建桌面任务")
            .navigationBarTitleDisplayMode(.inline)
            .toolbar {
                ToolbarItem(placement: .cancellationAction) {
                    Button("取消") { dismiss() }
                }
                ToolbarItem(placement: .confirmationAction) {
                    Button("创建") {
                        store.createTask(
                            title: title,
                            repoPath: repoPath,
                            agentId: agentId,
                            initialPrompt: prompt,
                            description: description,
                            useWorktree: useWorktree
                        )
                        dismiss()
                    }
                    .fontWeight(.semibold)
                    .disabled(title.trimmingCharacters(in: .whitespaces).isEmpty || repoPath.trimmingCharacters(in: .whitespaces).isEmpty)
                }
            }
            .onAppear {
                if repoPath.isEmpty {
                    repoPath = recentRepos.first ?? store.tasks.first?.repoPath ?? ""
                }
                if let first = store.agents.first(where: \.available) {
                    agentId = first.id
                }
            }
        }
        .presentationDetents([.large])
        .presentationDragIndicator(.visible)
    }
}
