import SwiftUI
import UIKit

private enum ConversationBlock: Identifiable {
    case userPrompt(EventNode)
    case processGroup([EventNode])
    case delegation(node: EventNode, delegatedRunId: String?, targetAgentId: String)
    case assistantMessage(EventNode)
    case errorNotice(EventNode)

    var id: String {
        switch self {
        case .userPrompt(let n): return "prompt_\(n.id)"
        case .processGroup(let list): return "proc_\(list.first?.id ?? "")"
        case .delegation(let n, _, _): return "del_\(n.id)"
        case .assistantMessage(let n): return "msg_\(n.id)"
        case .errorNotice(let n): return "err_\(n.id)"
        }
    }
}

private enum WorkbenchSheetPage {
    case control
    case approvals
    case diff
    case trace
    case newSubTopic
}

private struct ActiveDelegationSelection: Identifiable {
    let id: String
    let node: EventNode
    let delegatedRunId: String?
    let targetAgentId: String
}

private func groupConversationBlocks(_ nodes: [EventNode]) -> [ConversationBlock] {
    var blocks: [ConversationBlock] = []
    var pendingProcess: [EventNode] = []

    func flushProcess() {
        if !pendingProcess.isEmpty {
            blocks.append(.processGroup(pendingProcess))
            pendingProcess.removeAll()
        }
    }

    for node in nodes {
        if let parentTool = node.metaStrings["parentToolUseId"], !parentTool.isEmpty {
            continue
        }
        switch node.type {
        case "prompt":
            flushProcess()
            blocks.append(.userPrompt(node))
        case "delegation":
            flushProcess()
            let runId = node.metaStrings["delegatedRunId"]
                ?? node.metaStrings["childRunId"]
                ?? node.metaStrings["runId"]
            let target = node.metaStrings["targetAgentId"]
                ?? node.metaStrings["agentId"]
                ?? (node.agentId?.isEmpty == false ? node.agentId! : "claude")
            blocks.append(.delegation(node: node, delegatedRunId: runId, targetAgentId: target))
        case "thought", "tool_call", "tool_result", "status", "handover":
            pendingProcess.append(node)
        case "error":
            flushProcess()
            blocks.append(.errorNotice(node))
        case "message":
            flushProcess()
            blocks.append(.assistantMessage(node))
        default:
            break
        }
    }
    flushProcess()
    return blocks
}

struct TaskDetailView: View {
    @Bindable var store: PhasorAppStore
    let taskId: String

    @State private var draft = ""
    @State private var showControlSheet = false
    @State private var sheetPage: WorkbenchSheetPage = .control
    @State private var activeDelegation: ActiveDelegationSelection?
    @State private var autoFollowBottom = true

    private var task: TaskItem? {
        store.tasks.first(where: { $0.id == taskId })
    }

    private var runs: [RunItem] {
        store.runsByTask[taskId] ?? []
    }

    private var nodes: [EventNode] {
        store.nodesByTask[taskId] ?? []
    }

    private var blocks: [ConversationBlock] {
        groupConversationBlocks(nodes)
    }

    private var taskApprovals: [ApprovalRequest] {
        store.approvals.filter { $0.taskId == taskId }
    }

    private var taskQuestions: [UserQuestionRequest] {
        store.questions.filter { $0.taskId == taskId }
    }

    private var isRunning: Bool {
        runs.contains { $0.status == "running" || $0.status == "queued" }
    }

    private var rootTaskId: String {
        if let pid = task?.parentTaskId, !pid.isEmpty { return pid }
        return taskId
    }

    private var rootTask: TaskItem? {
        store.tasks.first(where: { $0.id == rootTaskId }) ?? task
    }

    private var subTopics: [TaskItem] {
        store.tasks.filter { $0.parentTaskId == rootTaskId }
    }

    private var showSubTopicStrip: Bool {
        !(task?.parentTaskId ?? "").isEmpty || !subTopics.isEmpty
    }

    private var changedFileCount: Int {
        store.diffByTask[taskId]?.changedFiles.count ?? 0
    }

    private var workbenchBadgeCount: Int {
        taskApprovals.count + taskQuestions.count + changedFileCount
    }

    var body: some View {
        VStack(spacing: 0) {
            singleRowNavHeader

            if showSubTopicStrip {
                subTopicStrip
            }

            Divider()

            if let activity = store.browserActivity,
               activity.isActive,
               activity.taskId.isEmpty || activity.taskId == taskId {
                BrowserActivityHudBanner(
                    activity: activity,
                    busy: store.browserBusy,
                    onStop: { store.stopBrowserActivity(taskId: taskId) }
                )
                .padding(.horizontal, 12)
                .padding(.top, 8)
            }

            if let originReq = store.browserOriginApprovals.first(where: { $0.taskId.isEmpty || $0.taskId == taskId }) {
                BrowserOriginApprovalCard(
                    request: originReq,
                    busy: store.browserBusy,
                    onDecide: { decision in
                        store.decideBrowserOriginApproval(requestId: originReq.requestId, decision: decision)
                    }
                )
                .padding(.horizontal, 12)
                .padding(.top, 8)
            }

            if let approval = taskApprovals.first {
                ApprovalBannerCard(approval: approval) { decision, optionId in
                    store.resolveApproval(id: approval.id, decision: decision, optionId: optionId)
                }
                .padding(.horizontal, 12)
                .padding(.top, 8)
            }

            if let qReq = taskQuestions.first {
                QuestionBannerCard(request: qReq) { answers, cancelled in
                    store.answerQuestion(id: qReq.id, answers: answers, cancelled: cancelled)
                }
                .id(qReq.id)
                .padding(.horizontal, 12)
                .padding(.top, 8)
            }

            chatStreamView

            liquidGlassCapsuleComposer
        }
        .background(PhasorPorcelain.canvas.ignoresSafeArea())
        .task(id: taskId) {
            await store.loadTaskDetails(taskId: taskId)
        }
        .sheet(isPresented: $showControlSheet) {
            WorkbenchControlSheet(
                store: store,
                task: task,
                rootTaskId: rootTaskId,
                nodes: nodes,
                diff: store.diffByTask[taskId],
                approvals: taskApprovals,
                questions: taskQuestions,
                page: $sheetPage
            )
        }
        .sheet(item: $activeDelegation) { selection in
            DelegationDetailSheet(
                store: store,
                taskId: taskId,
                selection: selection,
                allNodes: nodes,
                runs: runs
            )
        }
    }

    // MARK: - Single-Row Apple HIG Navigation Bar

    private var singleRowNavHeader: some View {
        let activeAgentId = task?.activeAgentId ?? "antigravity"
        let modelShort = PhasorBrandResolver.shortModelLabel(task?.activeModel)

        return HStack(spacing: 8) {
            Button {
                store.selectTask(nil)
            } label: {
                Image(systemName: "chevron.left")
                    .font(.system(size: 17, weight: .semibold))
                    .foregroundStyle(PhasorPorcelain.inkPrimary)
                    .frame(width: 34, height: 34)
                    .background(PhasorPorcelain.surfaceMuted, in: Circle())
            }

            Button {
                sheetPage = .control
                showControlSheet = true
            } label: {
                VStack(spacing: 2) {
                    Text(task?.title ?? "任务会话")
                        .font(.subheadline.weight(.semibold))
                        .foregroundStyle(PhasorPorcelain.inkPrimary)
                        .lineLimit(1)

                    HStack(spacing: 4) {
                        AgentBrandIconView(agentId: activeAgentId, size: 12)
                        Text(PhasorBrandResolver.displayName(for: activeAgentId))
                            .font(.caption2.weight(.medium))
                            .foregroundStyle(PhasorPorcelain.inkSecondary)
                        if !modelShort.isEmpty {
                            Text("·").font(.caption2).foregroundStyle(PhasorPorcelain.inkMuted)
                            ModelBrandIconView(modelName: task?.activeModel, fallbackAgentId: activeAgentId, size: 11)
                            Text(modelShort)
                                .font(.caption2.monospaced())
                                .foregroundStyle(PhasorPorcelain.inkMuted)
                                .lineLimit(1)
                        }
                    }
                }
                .frame(maxWidth: .infinity)
            }
            .buttonStyle(.plain)

            // Worker sub-topic quick merge button
            if let pid = task?.parentTaskId, !pid.isEmpty {
                Button {
                    store.mergeSubTopicToParent(taskId: taskId, autoContinueParent: true)
                } label: {
                    HStack(spacing: 3) {
                        Image(systemName: "arrow.triangle.merge")
                            .font(.system(size: 11, weight: .semibold))
                        Text("合并")
                            .font(.caption.weight(.semibold))
                    }
                    .foregroundStyle(PhasorPorcelain.emerald)
                    .padding(.horizontal, 10)
                    .padding(.vertical, 6)
                    .background(PhasorPorcelain.emeraldSoft, in: Capsule())
                }
            }

            // Workbench & Control Drawer button with badge
            Button {
                sheetPage = .control
                showControlSheet = true
            } label: {
                ZStack(alignment: .topTrailing) {
                    Image(systemName: "sidebar.right")
                        .font(.system(size: 16, weight: .medium))
                        .symbolRenderingMode(.hierarchical)
                        .foregroundStyle(PhasorPorcelain.inkPrimary)
                        .frame(width: 34, height: 34)
                        .background(PhasorPorcelain.surfaceMuted, in: Circle())

                    if workbenchBadgeCount > 0 {
                        Text("\(min(workbenchBadgeCount, 99))")
                            .font(.system(size: 9, weight: .bold))
                            .foregroundStyle(.white)
                            .padding(.horizontal, 4.5)
                            .padding(.vertical, 1)
                            .background(
                                (taskApprovals.count + taskQuestions.count) > 0
                                    ? PhasorPorcelain.amber
                                    : PhasorPorcelain.appleBlue,
                                in: Capsule()
                            )
                            .offset(x: 4, y: -3)
                    }
                }
            }
        }
        .padding(.horizontal, 12)
        .padding(.vertical, 8)
        .background(PhasorPorcelain.card)
    }

    // MARK: - Conditional Sub-Topic Horizontal Strip

    private var subTopicStrip: some View {
        ScrollView(.horizontal, showsIndicators: false) {
            HStack(spacing: 8) {
                if let root = rootTask {
                    subTopicPill(
                        label: "主控",
                        agentId: root.activeAgentId,
                        selected: taskId == root.id,
                        running: root.status == "running"
                    ) {
                        store.selectTask(root.id)
                    }
                }

                ForEach(subTopics) { sub in
                    subTopicPill(
                        label: String(sub.title.prefix(14)),
                        agentId: sub.activeAgentId,
                        selected: taskId == sub.id,
                        running: sub.status == "running"
                    ) {
                        store.selectTask(sub.id)
                    }
                }

                Button {
                    sheetPage = .newSubTopic
                    showControlSheet = true
                } label: {
                    HStack(spacing: 4) {
                        Image(systemName: "plus")
                            .font(.system(size: 11, weight: .bold))
                        Text("协作")
                            .font(.caption.weight(.semibold))
                    }
                    .foregroundStyle(PhasorPorcelain.appleBlue)
                    .padding(.horizontal, 10)
                    .padding(.vertical, 6)
                    .background(PhasorPorcelain.appleBlueSoft, in: Capsule())
                }
                .buttonStyle(.plain)
            }
            .padding(.horizontal, 12)
            .padding(.vertical, 7)
        }
        .background(PhasorPorcelain.card)
    }

    private func subTopicPill(
        label: String,
        agentId: String,
        selected: Bool,
        running: Bool,
        action: @escaping () -> Void
    ) -> some View {
        Button(action: action) {
            HStack(spacing: 5) {
                AgentBrandIconView(agentId: agentId, size: 13)
                Text(label)
                    .font(.caption.weight(.semibold))
                    .foregroundStyle(selected ? PhasorPorcelain.appleBlue : PhasorPorcelain.inkPrimary)
                    .lineLimit(1)
                if running {
                    Circle().fill(PhasorPorcelain.appleBlue).frame(width: 6, height: 6)
                }
            }
            .padding(.horizontal, 10)
            .padding(.vertical, 6)
            .background(selected ? PhasorPorcelain.appleBlueSoft : PhasorPorcelain.surfaceMuted, in: Capsule())
            .overlay(
                Capsule().stroke(selected ? PhasorPorcelain.appleBlue.opacity(0.45) : .clear, lineWidth: 1)
            )
        }
        .buttonStyle(.plain)
    }

    // MARK: - Conversation Stream

    private var chatStreamView: some View {
        let lastContentLen = nodes.last?.content.count ?? 0
        return ScrollViewReader { proxy in
            ZStack(alignment: .bottom) {
                ScrollView {
                    if blocks.isEmpty && !isRunning {
                        VStack(spacing: 10) {
                            AgentBrandIconView(agentId: task?.activeAgentId ?? "antigravity", size: 30)
                                .frame(width: 52, height: 52)
                                .background(PhasorPorcelain.card, in: RoundedRectangle(cornerRadius: 16, style: .continuous))
                                .overlay(RoundedRectangle(cornerRadius: 16, style: .continuous).stroke(PhasorPorcelain.hairline, lineWidth: 0.8))
                            Text("\(PhasorBrandResolver.displayName(for: task?.activeAgentId ?? "antigravity")) 已就绪")
                                .font(.subheadline.weight(.semibold))
                                .foregroundStyle(PhasorPorcelain.inkPrimary)
                            Text("指令在桌面端运行，过程与代码变更实时同步到手机")
                                .font(.caption)
                                .foregroundStyle(PhasorPorcelain.inkMuted)
                        }
                        .frame(maxWidth: .infinity)
                        .padding(.top, 96)
                    } else {
                        LazyVStack(alignment: .leading, spacing: 12) {
                            ForEach(blocks) { block in
                                blockView(block)
                                    .id(block.id)
                            }

                            if changedFileCount > 0 {
                                Button {
                                    sheetPage = .diff
                                    showControlSheet = true
                                } label: {
                                    HStack(spacing: 10) {
                                        ProcessTraceBadge(kind: .edit, boxSize: 28)
                                        VStack(alignment: .leading, spacing: 2) {
                                            Text("已修改 \(changedFileCount) 个文件")
                                                .font(.caption.weight(.semibold))
                                                .foregroundStyle(PhasorPorcelain.inkPrimary)
                                            Text((store.diffByTask[taskId]?.changedFiles.prefix(2) ?? []).joined(separator: " · "))
                                                .font(.caption2.monospaced())
                                                .foregroundStyle(PhasorPorcelain.inkMuted)
                                                .lineLimit(1)
                                        }
                                        Spacer()
                                        Text("查看 Diff")
                                            .font(.caption.weight(.semibold))
                                            .foregroundStyle(PhasorPorcelain.appleBlue)
                                        Image(systemName: "chevron.right")
                                            .font(.caption2.weight(.semibold))
                                            .foregroundStyle(PhasorPorcelain.appleBlue)
                                    }
                                    .padding(12)
                                    .background(PhasorPorcelain.card, in: RoundedRectangle(cornerRadius: 16, style: .continuous))
                                    .overlay(
                                        RoundedRectangle(cornerRadius: 16, style: .continuous)
                                            .stroke(PhasorPorcelain.hairline, lineWidth: 0.8)
                                    )
                                }
                                .buttonStyle(.plain)
                            }

                            if isRunning {
                                HStack(spacing: 8) {
                                    ProgressView().controlSize(.small)
                                    Text("桌面端正在实时执行...")
                                        .font(.caption)
                                        .foregroundStyle(PhasorPorcelain.appleBlue)
                                }
                                .padding(.vertical, 4)
                            }

                            Color.clear
                                .frame(height: 1)
                                .id("__bottom_anchor__")
                                .onAppear { autoFollowBottom = true }
                                .onDisappear { autoFollowBottom = false }
                        }
                        .padding(.horizontal, 14)
                        .padding(.vertical, 12)
                    }
                }
                .simultaneousGesture(
                    DragGesture(minimumDistance: 12).onChanged { value in
                        if value.translation.height > 16 {
                            autoFollowBottom = false
                        }
                    }
                )

                if !autoFollowBottom && !blocks.isEmpty {
                    Button {
                        autoFollowBottom = true
                        withAnimation(.easeOut(duration: 0.22)) {
                            proxy.scrollTo("__bottom_anchor__", anchor: .bottom)
                        }
                    } label: {
                        HStack(spacing: 4) {
                            Image(systemName: "arrow.down")
                                .font(.system(size: 11, weight: .bold))
                            Text(isRunning ? "查看最新输出" : "回到底部")
                                .font(.caption.weight(.semibold))
                        }
                        .foregroundStyle(PhasorPorcelain.appleBlue)
                        .padding(.horizontal, 12)
                        .padding(.vertical, 6)
                        .background(PhasorPorcelain.card, in: Capsule())
                        .overlay(Capsule().stroke(PhasorPorcelain.appleBlue.opacity(0.35), lineWidth: 1))
                        .shadow(color: Color.black.opacity(0.10), radius: 8, x: 0, y: 3)
                    }
                    .buttonStyle(.plain)
                    .padding(.bottom, 10)
                }
            }
            .onChange(of: blocks.count) { _, _ in
                if autoFollowBottom, !blocks.isEmpty {
                    withAnimation {
                        proxy.scrollTo("__bottom_anchor__", anchor: .bottom)
                    }
                }
            }
            .onChange(of: lastContentLen) { _, _ in
                if autoFollowBottom && isRunning {
                    proxy.scrollTo("__bottom_anchor__", anchor: .bottom)
                }
            }
        }
    }

    @ViewBuilder
    private func blockView(_ block: ConversationBlock) -> some View {
        switch block {
        case .userPrompt(let node):
            HStack {
                Spacer(minLength: 48)
                Text(node.content)
                    .font(.subheadline)
                    .foregroundStyle(.white)
                    .padding(.horizontal, 14)
                    .padding(.vertical, 10)
                    .background(PhasorPorcelain.appleBlue, in: RoundedRectangle(cornerRadius: 18, style: .continuous))
            }

        case .processGroup(let group):
            CollapsibleProcessGroupCard(
                nodes: group,
                isLiveRunning: isRunning && group.last?.id == nodes.last?.id
            )

        case .delegation(let node, let delRunId, let targetAgent):
            InlineDelegationCard(node: node, targetAgentId: targetAgent) {
                activeDelegation = ActiveDelegationSelection(
                    id: node.id,
                    node: node,
                    delegatedRunId: delRunId,
                    targetAgentId: targetAgent
                )
            }

        case .assistantMessage(let node):
            AssistantMessageCard(
                node: node,
                fallbackAgentId: task?.activeAgentId ?? "antigravity",
                fallbackModel: task?.activeModel,
                isSpeaking: store.voice.speakingMessageId == node.id,
                onToggleSpeak: {
                    let spoken = node.content.isEmpty ? (node.title ?? "") : node.content
                    store.toggleSpeakMessage(id: node.id, text: spoken)
                }
            )

        case .errorNotice(let node):
            HStack(alignment: .top, spacing: 10) {
                ProcessTraceBadge(kind: .error, boxSize: 26)
                Text(node.content.isEmpty ? (node.title ?? "Error") : node.content)
                    .font(.caption)
                    .foregroundStyle(PhasorPorcelain.rose)
                    .frame(maxWidth: .infinity, alignment: .leading)
            }
            .padding(12)
            .background(PhasorPorcelain.roseSoft, in: RoundedRectangle(cornerRadius: 16, style: .continuous))
        }
    }

    // MARK: - Single-Row Liquid Glass Floating Capsule Composer

    private var showVoiceBanner: Bool {
        store.voice.isListening
            || store.voice.isTranscribing
            || store.voice.toastMessage != nil
            || store.voice.errorMessage != nil
    }

    private var voiceFeedbackBanner: some View {
        let isError = store.voice.errorMessage != nil
        let isListening = store.voice.isListening
        let bannerText: String = {
            if let err = store.voice.errorMessage { return err }
            if isListening && !store.voice.interimText.isEmpty { return store.voice.interimText }
            if isListening { return "正在聆听…说完点「完成」即可填入输入框" }
            if store.voice.isTranscribing { return "正在校正项目热词…" }
            return store.voice.toastMessage ?? ""
        }()

        return HStack(spacing: 8) {
            Image(systemName: isListening ? "waveform" : (isError ? "exclamationmark.triangle.fill" : "sparkles"))
                .font(.system(size: 13, weight: .semibold))
                .foregroundStyle((isListening || isError) ? PhasorPorcelain.rose : PhasorPorcelain.appleBlue)

            Text(bannerText)
                .font(.caption)
                .foregroundStyle(isError ? PhasorPorcelain.rose : PhasorPorcelain.inkPrimary)
                .lineLimit(2)
                .frame(maxWidth: .infinity, alignment: .leading)

            if isListening {
                Button {
                    store.stopVoiceListening()
                } label: {
                    Text("完成")
                        .font(.caption2.weight(.semibold))
                        .foregroundStyle(.white)
                        .padding(.horizontal, 10)
                        .padding(.vertical, 5)
                        .background(PhasorPorcelain.rose, in: Capsule())
                }
                .buttonStyle(.plain)
            }
        }
        .padding(.horizontal, 12)
        .padding(.vertical, 8)
        .background(
            (isListening || isError) ? PhasorPorcelain.roseSoft : PhasorPorcelain.card,
            in: RoundedRectangle(cornerRadius: 16, style: .continuous)
        )
        .overlay(
            RoundedRectangle(cornerRadius: 16, style: .continuous)
                .stroke((isListening || isError) ? PhasorPorcelain.rose.opacity(0.35) : PhasorPorcelain.hairline, lineWidth: 0.9)
        )
        .padding(.horizontal, 12)
        .padding(.top, 4)
    }

    private var quickMentionTokens: [String] {
        let activeHandles = store.agents.filter(\.available).prefix(4).map { "@\($0.id)" }
        let handles = activeHandles.isEmpty ? ["@claude", "@codex", "@gemini"] : Array(activeHandles)
        return handles + ["/compact", "/plan", "/review", "/status"]
    }

    private var liquidGlassCapsuleComposer: some View {
        let canSend = !store.sendingPrompt && !draft.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty
        return VStack(spacing: 6) {
            if showVoiceBanner {
                voiceFeedbackBanner
            }

            ScrollView(.horizontal, showsIndicators: false) {
                HStack(spacing: 6) {
                    ForEach(quickMentionTokens, id: \.self) { token in
                        Button {
                            UIImpactFeedbackGenerator(style: .light).impactOccurred()
                            if draft.isEmpty {
                                draft = "\(token) "
                            } else if draft.hasSuffix(" ") {
                                draft += "\(token) "
                            } else {
                                draft += " \(token) "
                            }
                        } label: {
                            Text(token)
                                .font(.caption2.monospaced().weight(.medium))
                                .foregroundStyle(token.hasPrefix("@") ? PhasorPorcelain.appleBlue : PhasorPorcelain.inkSecondary)
                                .padding(.horizontal, 9)
                                .padding(.vertical, 4.5)
                                .background(PhasorPorcelain.card, in: Capsule())
                                .overlay(Capsule().stroke(PhasorPorcelain.hairline, lineWidth: 0.8))
                        }
                        .buttonStyle(.plain)
                    }
                }
                .padding(.horizontal, 14)
            }
            .padding(.top, showVoiceBanner ? 0 : 4)

            HStack(alignment: .bottom, spacing: 6) {
                Button {
                    sheetPage = .control
                    showControlSheet = true
                } label: {
                    Image(systemName: "plus")
                        .font(.system(size: 16, weight: .semibold))
                        .foregroundStyle(PhasorPorcelain.inkPrimary)
                        .frame(width: 36, height: 36)
                        .background(PhasorPorcelain.surfaceMuted, in: Circle())
                }

                Button {
                    store.toggleVoiceInput(taskId: taskId) { spoken in
                        let clean = spoken.trimmingCharacters(in: .whitespacesAndNewlines)
                        guard !clean.isEmpty else { return }
                        if store.autoSubmitVoice && !isRunning && !store.sendingPrompt {
                            store.sendTaskPrompt(taskId: taskId, prompt: clean)
                        } else {
                            let existing = draft.trimmingCharacters(in: .whitespacesAndNewlines)
                            draft = existing.isEmpty ? clean : "\(draft) \(clean)"
                        }
                    }
                } label: {
                    Image(systemName: store.voice.isListening ? "mic.slash.fill" : "mic")
                        .font(.system(size: 15, weight: .semibold))
                        .foregroundStyle(store.voice.isListening ? .white : PhasorPorcelain.inkPrimary)
                        .frame(width: 36, height: 36)
                        .background(
                            store.voice.isListening ? PhasorPorcelain.rose : PhasorPorcelain.surfaceMuted,
                            in: Circle()
                        )
                }
                .accessibilityLabel(store.voice.isListening ? "停止语音输入" : "语音转文字")

                TextField(
                    "发指令给 \(PhasorBrandResolver.displayName(for: task?.activeAgentId ?? "antigravity"))...",
                    text: $draft,
                    axis: .vertical
                )
                .font(.subheadline)
                .lineLimit(1...4)
                .padding(.vertical, 8)
                .padding(.horizontal, 4)

                if isRunning {
                    Button {
                        store.cancelActiveRun(taskId: taskId)
                    } label: {
                        Image(systemName: "stop.fill")
                            .font(.system(size: 14, weight: .bold))
                            .foregroundStyle(PhasorPorcelain.rose)
                            .frame(width: 36, height: 36)
                            .background(PhasorPorcelain.roseSoft, in: Circle())
                    }
                } else {
                    Button {
                        let clean = draft.trimmingCharacters(in: .whitespacesAndNewlines)
                        guard !clean.isEmpty else { return }
                        draft = ""
                        store.sendTaskPrompt(taskId: taskId, prompt: clean)
                    } label: {
                        Image(systemName: "arrow.up")
                            .font(.system(size: 15, weight: .bold))
                            .foregroundStyle(.white)
                            .frame(width: 36, height: 36)
                            .background(canSend ? PhasorPorcelain.appleBlue : PhasorPorcelain.inkMuted, in: Circle())
                    }
                    .disabled(!canSend)
                }
            }
            .padding(.horizontal, 8)
            .padding(.vertical, 6)
            .background(.ultraThinMaterial, in: RoundedRectangle(cornerRadius: 26, style: .continuous))
            .overlay(
                RoundedRectangle(cornerRadius: 26, style: .continuous)
                    .stroke(PhasorPorcelain.hairline, lineWidth: 0.9)
            )
            .shadow(color: Color.black.opacity(0.06), radius: 10, x: 0, y: 3)
            .padding(.horizontal, 12)
            .padding(.bottom, 8)
        }
    }
}

// MARK: - Collapsible Thinking & Tool Process Card

private struct CollapsibleProcessGroupCard: View {
    let nodes: [EventNode]
    let isLiveRunning: Bool
    @State private var expanded = false

    private var leadKind: ProcessTraceKind {
        if let last = nodes.last { return ProcessTraceKind.classify(last) }
        return .thought
    }

    private var summaryLine: String {
        guard let last = nodes.last else { return "推理思考" }
        if let t = last.title, !t.isEmpty { return t }
        return last.type == "thought" ? "推理思考" : String(last.content.prefix(40))
    }

    var body: some View {
        VStack(alignment: .leading, spacing: 0) {
            Button {
                withAnimation(.easeInOut(duration: 0.2)) {
                    expanded.toggle()
                }
            } label: {
                HStack(spacing: 10) {
                    ProcessTraceBadge(kind: leadKind, boxSize: 26)
                    VStack(alignment: .leading, spacing: 2) {
                        HStack(spacing: 6) {
                            Text(isLiveRunning ? "正在执行 · \(nodes.count) 步" : "思考与执行 · \(nodes.count) 步")
                                .font(.caption.weight(.semibold))
                                .foregroundStyle(PhasorPorcelain.inkPrimary)
                            if isLiveRunning {
                                ProgressView().controlSize(.mini)
                            }
                        }
                        Text(summaryLine)
                            .font(.caption2)
                            .foregroundStyle(PhasorPorcelain.inkMuted)
                            .lineLimit(1)
                    }
                    Spacer()
                    Image(systemName: expanded ? "chevron.up" : "chevron.down")
                        .font(.caption2.weight(.semibold))
                        .foregroundStyle(PhasorPorcelain.inkMuted)
                }
            }
            .buttonStyle(.plain)

            if expanded {
                Divider().padding(.vertical, 8)
                VStack(alignment: .leading, spacing: 8) {
                    ForEach(nodes) { step in
                        HStack(alignment: .top, spacing: 8) {
                            ProcessTraceBadge(kind: ProcessTraceKind.classify(step), boxSize: 22)
                            VStack(alignment: .leading, spacing: 2) {
                                Text((step.title?.isEmpty == false ? step.title! : (step.type == "thought" ? "推理思考" : step.type)))
                                    .font(.caption.weight(.semibold))
                                    .foregroundStyle(PhasorPorcelain.inkPrimary)
                                if !step.content.isEmpty {
                                    Text(String(step.content.prefix(320)))
                                        .font(.caption2)
                                        .foregroundStyle(PhasorPorcelain.inkSecondary)
                                        .lineLimit(5)
                                }
                            }
                        }
                    }
                }
            }
        }
        .padding(12)
        .background(PhasorPorcelain.card, in: RoundedRectangle(cornerRadius: 16, style: .continuous))
        .overlay(
            RoundedRectangle(cornerRadius: 16, style: .continuous)
                .stroke(PhasorPorcelain.hairline, lineWidth: 0.8)
        )
    }
}

// MARK: - Inline Delegation Card & Follow-Up Sheet

private struct InlineDelegationCard: View {
    let node: EventNode
    let targetAgentId: String
    let onTap: () -> Void

    private var statusSpec: (bg: Color, fg: Color, label: String) {
        switch node.metaStrings["status"] ?? "completed" {
        case "running", "queued": return (PhasorPorcelain.appleBlueSoft, PhasorPorcelain.appleBlue, "执行中")
        case "failed": return (PhasorPorcelain.roseSoft, PhasorPorcelain.rose, "失败")
        default: return (PhasorPorcelain.emeraldSoft, PhasorPorcelain.emerald, "已完成")
        }
    }

    var body: some View {
        let st = statusSpec
        Button(action: onTap) {
            HStack(spacing: 12) {
                AgentBrandIconView(agentId: targetAgentId, size: 20)
                    .frame(width: 34, height: 34)
                    .background(PhasorPorcelain.surfaceMuted, in: Circle())

                VStack(alignment: .leading, spacing: 3) {
                    HStack(spacing: 6) {
                        Text(node.title?.isEmpty == false ? node.title! : "内联委派 · \(PhasorBrandResolver.displayName(for: targetAgentId))")
                            .font(.caption.weight(.semibold))
                            .foregroundStyle(PhasorPorcelain.inkPrimary)
                            .lineLimit(1)
                        Text(st.label)
                            .font(.system(size: 10, weight: .semibold))
                            .foregroundStyle(st.fg)
                            .padding(.horizontal, 7)
                            .padding(.vertical, 2)
                            .background(st.bg, in: Capsule())
                    }
                    Text(node.content.isEmpty ? "轻触查看委派过程或继续向该专家追问" : node.content)
                        .font(.caption2)
                        .foregroundStyle(PhasorPorcelain.inkSecondary)
                        .lineLimit(2)
                }

                Spacer(minLength: 4)

                Image(systemName: "chevron.right")
                    .font(.caption.weight(.semibold))
                    .foregroundStyle(PhasorPorcelain.appleBlue)
            }
            .padding(12)
            .background(PhasorPorcelain.card, in: RoundedRectangle(cornerRadius: 18, style: .continuous))
            .overlay(
                RoundedRectangle(cornerRadius: 18, style: .continuous)
                    .stroke(PhasorPorcelain.appleBlue.opacity(0.28), lineWidth: 1)
            )
        }
        .buttonStyle(.plain)
    }
}

private struct AssistantMessageCard: View {
    let node: EventNode
    let fallbackAgentId: String
    let fallbackModel: String?
    let isSpeaking: Bool
    let onToggleSpeak: () -> Void

    var body: some View {
        let agentId = (node.agentId?.isEmpty == false ? node.agentId! : fallbackAgentId)
        let model = node.metaStrings["model"] ?? fallbackModel
        let modelShort = PhasorBrandResolver.shortModelLabel(model)
        let messageText = node.content.isEmpty ? (node.title ?? "") : node.content

        VStack(alignment: .leading, spacing: 8) {
            HStack(spacing: 6) {
                AgentBrandIconView(agentId: agentId, size: 15)
                Text(PhasorBrandResolver.displayName(for: agentId))
                    .font(.caption.weight(.semibold))
                    .foregroundStyle(PhasorPorcelain.inkPrimary)
                if !modelShort.isEmpty {
                    HStack(spacing: 4) {
                        ModelBrandIconView(modelName: model, fallbackAgentId: agentId, size: 11)
                        Text(modelShort)
                            .font(.caption2.monospaced())
                            .foregroundStyle(PhasorPorcelain.inkSecondary)
                            .lineLimit(1)
                    }
                    .padding(.horizontal, 7)
                    .padding(.vertical, 2)
                    .background(PhasorPorcelain.surfaceMuted, in: Capsule())
                }
                Spacer(minLength: 4)
                if !messageText.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty {
                    Button(action: onToggleSpeak) {
                        Image(systemName: isSpeaking ? "speaker.slash.fill" : "speaker.wave.2")
                            .font(.system(size: 12, weight: .semibold))
                            .foregroundStyle(isSpeaking ? PhasorPorcelain.appleBlue : PhasorPorcelain.inkMuted)
                            .frame(width: 26, height: 26)
                            .background(
                                isSpeaking ? PhasorPorcelain.appleBlueSoft : PhasorPorcelain.surfaceMuted,
                                in: Circle()
                            )
                    }
                    .buttonStyle(.plain)
                    .accessibilityLabel(isSpeaking ? "停止朗读" : "朗读回复")
                }
            }

            PhasorMarkdownView(
                content: messageText,
                textColor: PhasorPorcelain.inkPrimary
            )
        }
        .padding(14)
        .frame(maxWidth: .infinity, alignment: .leading)
        .background(PhasorPorcelain.card, in: RoundedRectangle(cornerRadius: 18, style: .continuous))
        .overlay(
            RoundedRectangle(cornerRadius: 18, style: .continuous)
                .stroke(PhasorPorcelain.hairline, lineWidth: 0.8)
        )
    }
}

private struct DelegationDetailSheet: View {
    @Environment(\.dismiss) private var dismiss
    @Bindable var store: PhasorAppStore
    let taskId: String
    let selection: ActiveDelegationSelection
    let allNodes: [EventNode]
    let runs: [RunItem]

    @State private var followUpDraft = ""

    private var targetRunId: String {
        selection.delegatedRunId ?? selection.node.runId
    }

    private var relatedNodes: [EventNode] {
        allNodes.filter { $0.runId == targetRunId && $0.id != selection.node.id }
    }

    var body: some View {
        NavigationStack {
            VStack(spacing: 0) {
                ScrollView {
                    LazyVStack(alignment: .leading, spacing: 10) {
                        if !selection.node.content.isEmpty {
                            Text(selection.node.content)
                                .font(.subheadline)
                                .foregroundStyle(PhasorPorcelain.inkPrimary)
                                .padding(12)
                                .frame(maxWidth: .infinity, alignment: .leading)
                                .background(PhasorPorcelain.canvas, in: RoundedRectangle(cornerRadius: 14, style: .continuous))
                        }

                        ForEach(relatedNodes) { step in
                            TraceRowCard(node: step)
                        }
                    }
                    .padding(14)
                }

                if !targetRunId.isEmpty {
                    HStack(spacing: 8) {
                        TextField("继续向该委派专家追问...", text: $followUpDraft)
                            .font(.subheadline)
                            .padding(.horizontal, 12)
                            .padding(.vertical, 9)
                            .background(PhasorPorcelain.surfaceMuted, in: Capsule())

                        Button {
                            let text = followUpDraft.trimmingCharacters(in: .whitespacesAndNewlines)
                            guard !text.isEmpty else { return }
                            followUpDraft = ""
                            store.followUpDelegation(taskId: taskId, runId: targetRunId, prompt: text)
                        } label: {
                            Image(systemName: "arrow.up")
                                .font(.system(size: 14, weight: .bold))
                                .foregroundStyle(.white)
                                .frame(width: 34, height: 34)
                                .background(
                                    followUpDraft.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty
                                        ? PhasorPorcelain.inkMuted
                                        : PhasorPorcelain.appleBlue,
                                    in: Circle()
                                )
                        }
                        .disabled(store.sendingPrompt || followUpDraft.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty)
                    }
                    .padding(12)
                    .background(PhasorPorcelain.card)
                    .overlay(alignment: .top) { Divider() }
                }
            }
            .background(PhasorPorcelain.card.ignoresSafeArea())
            .navigationTitle(selection.node.title?.isEmpty == false ? selection.node.title! : PhasorBrandResolver.displayName(for: selection.targetAgentId))
            .navigationBarTitleDisplayMode(.inline)
            .toolbar {
                ToolbarItem(placement: .topBarLeading) {
                    AgentBrandIconView(agentId: selection.targetAgentId, size: 20)
                }
                ToolbarItem(placement: .confirmationAction) {
                    Button("完成") { dismiss() }
                }
            }
        }
        .presentationDetents([.medium, .large])
        .presentationDragIndicator(.visible)
    }
}

// MARK: - Quick Control & Workbench Bottom Sheet

private struct WorkbenchControlSheet: View {
    @Environment(\.dismiss) private var dismiss
    @Bindable var store: PhasorAppStore
    let task: TaskItem?
    let rootTaskId: String
    let nodes: [EventNode]
    let diff: DiffResponse?
    let approvals: [ApprovalRequest]
    let questions: [UserQuestionRequest]
    @Binding var page: WorkbenchSheetPage

    @State private var subTitle = ""
    @State private var subPrompt = ""
    @State private var subAgent = "claude"
    @State private var isolatedWorktree = false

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

    private var currentAgent: AgentDetection? {
        availableAgents.first(where: { $0.id == task?.activeAgentId })
    }

    var body: some View {
        NavigationStack {
            Group {
                switch page {
                case .control:
                    controlHubView
                case .approvals:
                    ApprovalsInboxView(store: store)
                case .diff:
                    DiffViewerContent(diff: diff)
                case .trace:
                    ScrollView {
                        LazyVStack(spacing: 8) {
                            ForEach(nodes) { node in
                                TraceRowCard(node: node)
                            }
                        }
                        .padding(14)
                    }
                    .background(PhasorPorcelain.canvas)
                case .newSubTopic:
                    newSubTopicView
                }
            }
            .navigationTitle(sheetTitle)
            .navigationBarTitleDisplayMode(.inline)
            .toolbar {
                if page != .control {
                    ToolbarItem(placement: .topBarLeading) {
                        Button {
                            page = .control
                        } label: {
                            HStack(spacing: 3) {
                                Image(systemName: "chevron.left")
                                Text("返回")
                            }
                        }
                    }
                }
                ToolbarItem(placement: .confirmationAction) {
                    Button("完成") { dismiss() }
                }
            }
            .onAppear {
                if let aid = task?.activeAgentId { subAgent = aid }
            }
        }
        .presentationDetents([.medium, .large])
        .presentationDragIndicator(.visible)
    }

    private var sheetTitle: String {
        switch page {
        case .control: return "工作台与执行控制"
        case .approvals: return "审批与提问"
        case .diff: return "代码变更 Diff"
        case .trace: return "完整过程树 (\(nodes.count))"
        case .newSubTopic: return "新建协作子主题"
        }
    }

    private var controlHubView: some View {
        ScrollView {
            VStack(alignment: .leading, spacing: 18) {
                // 4 Workbench Action Tiles
                HStack(spacing: 10) {
                    workbenchTile(
                        title: "审批 (\(approvals.count + questions.count))",
                        symbol: "checkmark.shield",
                        tint: PhasorPorcelain.amber,
                        bg: PhasorPorcelain.amberSoft
                    ) { page = .approvals }

                    workbenchTile(
                        title: "Diff (\(diff?.changedFiles.count ?? 0))",
                        symbol: "chevron.left.forwardslash.chevron.right",
                        tint: PhasorPorcelain.emerald,
                        bg: PhasorPorcelain.emeraldSoft
                    ) { page = .diff }

                    workbenchTile(
                        title: "过程树",
                        symbol: "point.3.connected.trianglepath.dotted",
                        tint: PhasorPorcelain.appleBlue,
                        bg: PhasorPorcelain.appleBlueSoft
                    ) { page = .trace }

                    workbenchTile(
                        title: "+ 协作",
                        symbol: "arrow.triangle.branch",
                        tint: PhasorPorcelain.applePurple,
                        bg: PhasorPorcelain.applePurpleSoft
                    ) { page = .newSubTopic }
                }

                if let task {
                    // Agent Picker with Official Multi-color SVG Logos
                    VStack(alignment: .leading, spacing: 8) {
                        Text("切换主力 Agent")
                            .font(.caption.weight(.semibold))
                            .foregroundStyle(PhasorPorcelain.inkSecondary)
                        ScrollView(.horizontal, showsIndicators: false) {
                            HStack(spacing: 8) {
                                ForEach(availableAgents) { agent in
                                    let active = agent.id == task.activeAgentId
                                    Button {
                                        if !active {
                                            store.updateTaskSettings(
                                                taskId: task.id,
                                                activeAgentId: agent.id,
                                                activeModel: agent.defaultModel
                                            )
                                        }
                                    } label: {
                                        HStack(spacing: 7) {
                                            AgentBrandIconView(agentId: agent.id, size: 17)
                                            Text(PhasorBrandResolver.displayName(for: agent.id))
                                                .font(.caption.weight(.semibold))
                                                .foregroundStyle(active ? PhasorPorcelain.appleBlue : PhasorPorcelain.inkPrimary)
                                        }
                                        .padding(.horizontal, 11)
                                        .padding(.vertical, 8)
                                        .background(active ? PhasorPorcelain.appleBlueSoft : PhasorPorcelain.surfaceMuted, in: RoundedRectangle(cornerRadius: 12, style: .continuous))
                                        .overlay(
                                            RoundedRectangle(cornerRadius: 12, style: .continuous)
                                                .stroke(active ? PhasorPorcelain.appleBlue : .clear, lineWidth: 1.1)
                                        )
                                    }
                                    .buttonStyle(.plain)
                                }
                            }
                        }
                    }

                    // Model Picker with Official Model Logos
                    if let models = currentAgent?.models, !models.isEmpty {
                        VStack(alignment: .leading, spacing: 8) {
                            Text("切换模型")
                                .font(.caption.weight(.semibold))
                                .foregroundStyle(PhasorPorcelain.inkSecondary)
                            ScrollView(.horizontal, showsIndicators: false) {
                                HStack(spacing: 8) {
                                    ForEach(models) { opt in
                                        let active = (task.activeModel ?? currentAgent?.defaultModel) == opt.id
                                        Button {
                                            store.updateTaskSettings(taskId: task.id, activeModel: opt.id)
                                        } label: {
                                            HStack(spacing: 6) {
                                                ModelBrandIconView(modelName: opt.id, fallbackAgentId: task.activeAgentId, size: 13)
                                                Text(opt.label?.isEmpty == false ? opt.label! : PhasorBrandResolver.shortModelLabel(opt.id))
                                                    .font(.caption.weight(.medium))
                                                    .foregroundStyle(active ? PhasorPorcelain.appleBlue : PhasorPorcelain.inkPrimary)
                                            }
                                            .padding(.horizontal, 10)
                                            .padding(.vertical, 8)
                                            .background(active ? PhasorPorcelain.appleBlueSoft : PhasorPorcelain.canvas, in: RoundedRectangle(cornerRadius: 12, style: .continuous))
                                            .overlay(
                                                RoundedRectangle(cornerRadius: 12, style: .continuous)
                                                    .stroke(active ? PhasorPorcelain.appleBlue : PhasorPorcelain.hairline, lineWidth: 0.9)
                                            )
                                        }
                                        .buttonStyle(.plain)
                                    }
                                }
                            }
                        }
                    }

                    // Execution Mode Picker
                    VStack(alignment: .leading, spacing: 8) {
                        Text("执行权限模式")
                            .font(.caption.weight(.semibold))
                            .foregroundStyle(PhasorPorcelain.inkSecondary)
                        HStack(spacing: 8) {
                            modeButton(task: task, key: "plan", label: "规划只读")
                            modeButton(task: task, key: "accept-edits", label: "命令需审批")
                            modeButton(task: task, key: "full-auto", label: "全自动执行")
                        }
                    }
                }

                // Voice input behavior toggle
                VStack(alignment: .leading, spacing: 4) {
                    Toggle(
                        isOn: Binding(
                            get: { store.autoSubmitVoice },
                            set: { store.setAutoSubmitVoice($0) }
                        )
                    ) {
                        VStack(alignment: .leading, spacing: 2) {
                            Text("语音说完自动发送")
                                .font(.caption.weight(.semibold))
                                .foregroundStyle(PhasorPorcelain.inkPrimary)
                            Text("关闭时识别结果先填入输入框，方便二次修改")
                                .font(.caption2)
                                .foregroundStyle(PhasorPorcelain.inkMuted)
                        }
                    }
                    .tint(PhasorPorcelain.appleBlue)
                }
                .padding(12)
                .background(PhasorPorcelain.canvas, in: RoundedRectangle(cornerRadius: 14, style: .continuous))
                .overlay(
                    RoundedRectangle(cornerRadius: 14, style: .continuous)
                        .stroke(PhasorPorcelain.hairline, lineWidth: 0.8)
                )
            }
            .padding(18)
        }
        .background(PhasorPorcelain.card.ignoresSafeArea())
    }

    private func workbenchTile(
        title: String,
        symbol: String,
        tint: Color,
        bg: Color,
        action: @escaping () -> Void
    ) -> some View {
        Button(action: action) {
            VStack(spacing: 6) {
                Image(systemName: symbol)
                    .font(.system(size: 18, weight: .semibold))
                    .symbolRenderingMode(.hierarchical)
                    .foregroundStyle(tint)
                Text(title)
                    .font(.caption2.weight(.semibold))
                    .foregroundStyle(PhasorPorcelain.inkPrimary)
                    .lineLimit(1)
            }
            .frame(maxWidth: .infinity)
            .padding(.vertical, 12)
            .background(bg, in: RoundedRectangle(cornerRadius: 15, style: .continuous))
        }
        .buttonStyle(.plain)
    }

    private func modeButton(task: TaskItem, key: String, label: String) -> some View {
        let active = (task.executionMode ?? "full-auto") == key
        return Button {
            store.updateTaskSettings(taskId: task.id, executionMode: key)
        } label: {
            Text(label)
                .font(.caption.weight(.semibold))
                .foregroundStyle(active ? PhasorPorcelain.appleBlue : PhasorPorcelain.inkSecondary)
                .frame(maxWidth: .infinity)
                .padding(.vertical, 10)
                .background(active ? PhasorPorcelain.appleBlueSoft : PhasorPorcelain.surfaceMuted, in: RoundedRectangle(cornerRadius: 12, style: .continuous))
                .overlay(
                    RoundedRectangle(cornerRadius: 12, style: .continuous)
                        .stroke(active ? PhasorPorcelain.appleBlue : .clear, lineWidth: 1)
                )
        }
        .buttonStyle(.plain)
    }

    private var newSubTopicView: some View {
        Form {
            Section("协作子主题") {
                TextField("子主题名称（如：样式审查 / 单元测试）", text: $subTitle)
                TextField("委派任务说明（可选）", text: $subPrompt, axis: .vertical)
                    .lineLimit(2...4)
            }
            Section("指派 Agent") {
                Picker("Agent", selection: $subAgent) {
                    ForEach(availableAgents) { agent in
                        Text(PhasorBrandResolver.displayName(for: agent.id)).tag(agent.id)
                    }
                }
            }
            Section("隔离方式") {
                Toggle("创建独立 Git Worktree 分支", isOn: $isolatedWorktree)
            }
            Section {
                Button("启动协作子主题") {
                    store.createSubTopic(
                        parentTaskId: rootTaskId,
                        title: subTitle,
                        agentId: subAgent,
                        worktreeMode: isolatedWorktree ? "isolated_worktree" : "shared_parent",
                        initialPrompt: subPrompt
                    )
                    dismiss()
                }
                .fontWeight(.semibold)
                .disabled(subTitle.trimmingCharacters(in: .whitespaces).isEmpty && subPrompt.trimmingCharacters(in: .whitespaces).isEmpty)
            }
        }
    }
}

// MARK: - Supporting Views

private struct TraceRowCard: View {
    let node: EventNode

    var body: some View {
        HStack(alignment: .top, spacing: 10) {
            ProcessTraceBadge(kind: ProcessTraceKind.classify(node), boxSize: 26)
            VStack(alignment: .leading, spacing: 4) {
                HStack {
                    Text(node.title?.isEmpty == false ? node.title! : node.type.uppercased())
                        .font(.caption.weight(.semibold))
                        .foregroundStyle(PhasorPorcelain.inkPrimary)
                        .lineLimit(1)
                    Spacer()
                    if let aid = node.agentId, !aid.isEmpty {
                        HStack(spacing: 4) {
                            AgentBrandIconView(agentId: aid, size: 12)
                            Text(PhasorBrandResolver.displayName(for: aid))
                                .font(.caption2)
                                .foregroundStyle(PhasorPorcelain.inkMuted)
                        }
                    }
                }
                if !node.content.isEmpty {
                    Text(String(node.content.prefix(340)))
                        .font(.caption2)
                        .foregroundStyle(PhasorPorcelain.inkSecondary)
                        .lineLimit(4)
                }
            }
        }
        .padding(11)
        .frame(maxWidth: .infinity, alignment: .leading)
        .background(PhasorPorcelain.card, in: RoundedRectangle(cornerRadius: 14, style: .continuous))
        .overlay(
            RoundedRectangle(cornerRadius: 14, style: .continuous)
                .stroke(PhasorPorcelain.hairline, lineWidth: 0.8)
        )
    }
}

private struct DiffViewerContent: View {
    let diff: DiffResponse?

    var body: some View {
        StructuredDiffContentView(diff: diff)
    }
}

struct ApprovalBannerCard: View {
    let approval: ApprovalRequest
    let onResolve: (String, String?) -> Void

    var body: some View {
        VStack(alignment: .leading, spacing: 9) {
            HStack(spacing: 8) {
                ProcessTraceBadge(kind: .approval, boxSize: 26)
                VStack(alignment: .leading, spacing: 1) {
                    Text("待审批 · \(approval.title)")
                        .font(.subheadline.weight(.semibold))
                        .foregroundStyle(PhasorPorcelain.inkPrimary)
                    if let tool = approval.toolName, !tool.isEmpty {
                        Text(tool)
                            .font(.caption2.monospaced())
                            .foregroundStyle(PhasorPorcelain.amber)
                    }
                }
            }
            if let desc = approval.description, !desc.isEmpty {
                Text(desc)
                    .font(.caption)
                    .foregroundStyle(PhasorPorcelain.inkSecondary)
            }

            if let customOptions = approval.options, !customOptions.isEmpty {
                ScrollView(.horizontal, showsIndicators: false) {
                    HStack(spacing: 8) {
                        ForEach(customOptions) { opt in
                            let optId = opt.optionId ?? opt.rawId
                            let kindLower = opt.kind.lowercased()
                            let decision: String = {
                                if kindLower.contains("reject") || kindLower.contains("deny") { return "reject" }
                                if kindLower.contains("always") { return "allow_always" }
                                return "allow_once"
                            }()
                            if decision == "reject" {
                                Button(opt.label, role: .destructive) {
                                    UIImpactFeedbackGenerator(style: .medium).impactOccurred()
                                    onResolve(decision, optId)
                                }
                                .buttonStyle(.bordered)
                            } else {
                                Button(opt.label) {
                                    UIImpactFeedbackGenerator(style: .medium).impactOccurred()
                                    onResolve(decision, optId)
                                }
                                .buttonStyle(.borderedProminent)
                                .tint(PhasorPorcelain.appleBlue)
                            }
                        }
                    }
                }
                .controlSize(.small)
            } else {
                HStack(spacing: 8) {
                    Button("拒绝", role: .destructive) {
                        UIImpactFeedbackGenerator(style: .medium).impactOccurred()
                        onResolve("reject", nil)
                    }
                    .buttonStyle(.bordered)

                    Button("始终允许") {
                        UIImpactFeedbackGenerator(style: .medium).impactOccurred()
                        onResolve("allow_always", nil)
                    }
                    .buttonStyle(.bordered)

                    Button("允许") {
                        UIImpactFeedbackGenerator(style: .medium).impactOccurred()
                        onResolve("allow_once", nil)
                    }
                    .buttonStyle(.borderedProminent)
                    .tint(PhasorPorcelain.appleBlue)
                }
                .controlSize(.small)
            }
        }
        .padding(13)
        .frame(maxWidth: .infinity, alignment: .leading)
        .background(PhasorPorcelain.amberSoft, in: RoundedRectangle(cornerRadius: 16, style: .continuous))
        .overlay(RoundedRectangle(cornerRadius: 16, style: .continuous).stroke(PhasorPorcelain.amber.opacity(0.32), lineWidth: 1))
    }
}

struct QuestionBannerCard: View {
    let request: UserQuestionRequest
    let onSubmit: ([String: [String]], Bool) -> Void

    @State private var selectedByKey: [String: Set<String>] = [:]
    @State private var customTextByKey: [String: String] = [:]

    private func questionKey(for item: UserQuestionItem, index: Int) -> String {
        if let id = item.id, !id.isEmpty { return id }
        return item.question.isEmpty ? "q_\(index)" : item.question
    }

    private var hasValidAnswers: Bool {
        guard !request.questions.isEmpty else { return false }
        for (idx, q) in request.questions.enumerated() {
            let key = questionKey(for: q, index: idx)
            let sel = selectedByKey[key] ?? []
            let custom = (customTextByKey[key] ?? "").trimmingCharacters(in: .whitespacesAndNewlines)
            if sel.isEmpty && custom.isEmpty {
                return false
            }
        }
        return true
    }

    private func seedRecommendedSelections() {
        var initial: [String: Set<String>] = [:]
        for (idx, q) in request.questions.enumerated() {
            let key = questionKey(for: q, index: idx)
            let rec = (q.options ?? []).filter { $0.recommended == true }.map(\.label)
            if q.multiSelect == true {
                initial[key] = Set(rec)
            } else if let firstRec = rec.first {
                initial[key] = [firstRec]
            } else {
                initial[key] = []
            }
        }
        selectedByKey = initial
        customTextByKey = [:]
    }

    var body: some View {
        if !request.questions.isEmpty {
            VStack(alignment: .leading, spacing: 10) {
                if let title = request.title, !title.isEmpty, request.questions.count > 1 {
                    Text("\(title)（共 \(request.questions.count) 题）")
                        .font(.caption.weight(.semibold))
                        .foregroundStyle(PhasorPorcelain.appleBlue)
                }

                ForEach(Array(request.questions.enumerated()), id: \.offset) { idx, item in
                    let key = questionKey(for: item, index: idx)
                    let chosenSet = selectedByKey[key] ?? []
                    let customBinding = Binding<String>(
                        get: { customTextByKey[key] ?? "" },
                        set: { customTextByKey[key] = $0 }
                    )

                    VStack(alignment: .leading, spacing: 7) {
                        if let header = item.header, !header.isEmpty {
                            Text(header)
                                .font(.caption2.monospaced().weight(.semibold))
                                .foregroundStyle(PhasorPorcelain.appleBlue)
                        }
                        Text(request.questions.count > 1 ? "\(idx + 1). \(item.question)" : item.question)
                            .font(.subheadline.weight(.semibold))
                            .foregroundStyle(PhasorPorcelain.inkPrimary)

                        ForEach(item.options ?? [], id: \.label) { opt in
                            let isChosen = chosenSet.contains(opt.label)
                            Button {
                                UIImpactFeedbackGenerator(style: .light).impactOccurred()
                                var next = chosenSet
                                if item.multiSelect == true {
                                    if isChosen { next.remove(opt.label) } else { next.insert(opt.label) }
                                } else {
                                    next = [opt.label]
                                }
                                selectedByKey[key] = next
                            } label: {
                                HStack(alignment: .top, spacing: 8) {
                                    Image(systemName: isChosen ? "checkmark.circle.fill" : "circle")
                                        .foregroundStyle(isChosen ? PhasorPorcelain.appleBlue : PhasorPorcelain.inkMuted)
                                    VStack(alignment: .leading, spacing: 2) {
                                        Text(opt.recommended == true ? "\(opt.label)（推荐）" : opt.label)
                                            .font(.caption.weight(.medium))
                                            .foregroundStyle(PhasorPorcelain.inkPrimary)
                                        if let desc = opt.description, !desc.isEmpty {
                                            Text(desc)
                                                .font(.caption2)
                                                .foregroundStyle(PhasorPorcelain.inkMuted)
                                        }
                                    }
                                    Spacer()
                                }
                                .padding(8)
                                .background(PhasorPorcelain.card, in: RoundedRectangle(cornerRadius: 10, style: .continuous))
                            }
                            .buttonStyle(.plain)
                        }

                        TextField("或输入其他补充回答...", text: customBinding)
                            .font(.caption)
                            .padding(8)
                            .background(PhasorPorcelain.card, in: RoundedRectangle(cornerRadius: 10, style: .continuous))
                    }

                    if idx < request.questions.count - 1 {
                        Divider()
                    }
                }

                HStack {
                    Button("取消") { onSubmit([:], true) }
                        .buttonStyle(.bordered)
                    Button("提交回答") {
                        UIImpactFeedbackGenerator(style: .medium).impactOccurred()
                        var payload: [String: [String]] = [:]
                        for (idx, item) in request.questions.enumerated() {
                            let key = questionKey(for: item, index: idx)
                            var values = Array(selectedByKey[key] ?? [])
                            let clean = (customTextByKey[key] ?? "").trimmingCharacters(in: .whitespacesAndNewlines)
                            if !clean.isEmpty { values.append(clean) }
                            payload[key] = values
                        }
                        onSubmit(payload, false)
                    }
                    .buttonStyle(.borderedProminent)
                    .tint(PhasorPorcelain.appleBlue)
                    .disabled(!hasValidAnswers)
                }
                .controlSize(.small)
            }
            .padding(13)
            .background(PhasorPorcelain.appleBlueSoft.opacity(0.85), in: RoundedRectangle(cornerRadius: 16, style: .continuous))
            .onAppear {
                seedRecommendedSelections()
            }
            .onChange(of: request.id) { _, _ in
                seedRecommendedSelections()
            }
        }
    }
}
