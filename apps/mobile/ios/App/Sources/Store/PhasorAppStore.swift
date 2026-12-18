import Foundation
import Observation
import UIKit

@MainActor
@Observable
final class PhasorAppStore {
    let vault = KeychainHostVault()
    let api = PhasorAPIClient()
    let ws: PhasorWebSocketClient
    let voice = VoiceAssistantService()

    var hosts: [DesktopHostProfile] = []
    var activeHost: DesktopHostProfile?
    var connectionState: ConnectionState = .disconnected
    var biometricLockEnabled: Bool = false
    var autoSubmitVoice: Bool = false
    var unlocked: Bool = true
    var pairingBusy: Bool = false
    var errorBanner: String?

    var hostHealth: HealthResponse?
    var agents: [AgentDetection] = []
    var tasks: [TaskItem] = []
    var selectedTaskId: String?
    var runsByTask: [String: [RunItem]] = [:]
    var nodesByTask: [String: [EventNode]] = [:]
    var diffByTask: [String: DiffResponse] = [:]
    var approvals: [ApprovalRequest] = []
    var questions: [UserQuestionRequest] = []
    var botState: BotStateSnapshot = BotStateSnapshot()

    var loadingTasks: Bool = false
    var sendingPrompt: Bool = false
    var sendingBot: Bool = false

    var availableUpdate: AppUpdateInfo?
    var updateBannerDismissed: Bool = false
    var checkingUpdate: Bool = false
    var updateStatusMessage: String?

    private let decoder = JSONDecoder()
    private var hadConnectedOnce = false

    init() {
        self.ws = PhasorWebSocketClient(api: api)
        self.hosts = vault.listHosts()
        let savedActiveId = vault.activeHostId()
        self.activeHost = hosts.first(where: { $0.id == savedActiveId }) ?? hosts.first
        self.biometricLockEnabled = vault.isBiometricLockEnabled()
        self.autoSubmitVoice = vault.isAutoSubmitVoiceEnabled()
        self.unlocked = !biometricLockEnabled || activeHost == nil

        ws.onStateChange = { [weak self] state in
            guard let self else { return }
            self.connectionState = state
            if state == .connected && self.hadConnectedOnce {
                Task { await self.refreshWorkspace() }
            }
            if state == .connected {
                self.hadConnectedOnce = true
            }
        }
        ws.onRawEvent = { [weak self] data in
            self?.handleWsPayload(data)
        }

        if let activeHost, unlocked {
            connect(host: activeHost)
        }
        checkForUpdates(manual: false)
    }

    func checkForUpdates(manual: Bool = true) {
        guard !checkingUpdate else { return }
        checkingUpdate = true
        if manual {
            updateStatusMessage = "正在检查最新版本..."
        }
        Task {
            do {
                let info = try await AppUpdateChecker.checkLatestRelease()
                checkingUpdate = false
                availableUpdate = info
                if info != nil && manual {
                    updateBannerDismissed = false
                }
                if let info {
                    updateStatusMessage = "发现新版本 v\(info.version)"
                } else if manual {
                    updateStatusMessage = "当前已是最新版本 (v\(AppUpdateChecker.currentAppVersion))"
                }
            } catch {
                checkingUpdate = false
                if manual {
                    updateStatusMessage = error.localizedDescription
                }
            }
        }
    }

    func dismissUpdateBanner() {
        updateBannerDismissed = true
    }

    func activeToken() -> String {
        guard let activeHost else { return "" }
        return vault.token(for: activeHost.id)
    }

    func unlockWithBiometrics() {
        Task {
            let ok = await BiometricAuthenticator.authenticate(reason: "解锁 Phasor 桌面端远程控制")
            if ok {
                unlocked = true
                if let activeHost {
                    connect(host: activeHost)
                }
            }
        }
    }

    func setBiometricLock(_ enabled: Bool) {
        vault.setBiometricLockEnabled(enabled)
        biometricLockEnabled = enabled
    }

    func setAutoSubmitVoice(_ enabled: Bool) {
        vault.setAutoSubmitVoiceEnabled(enabled)
        autoSubmitVoice = enabled
    }

    func toggleVoiceInput(taskId: String?, onTranscriptReady: @escaping (String) -> Void) {
        if voice.isListening {
            voice.stopListening()
            return
        }
        voice.startListening { [weak self] rawText in
            guard let self else { return }
            let trimmed = rawText.trimmingCharacters(in: .whitespacesAndNewlines)
            guard !trimmed.isEmpty else { return }
            guard let host = self.activeHost else {
                onTranscriptReady(trimmed)
                return
            }
            let token = self.vault.token(for: host.id)
            self.voice.isTranscribing = true
            Task { [weak self] in
                guard let self else { return }
                var finalText = trimmed
                do {
                    let corrected = try await self.api.correctVoiceText(
                        baseUrl: host.baseUrl,
                        token: token,
                        text: trimmed,
                        taskId: taskId
                    )
                    if let candidate = corrected.text?.trimmingCharacters(in: .whitespacesAndNewlines),
                       !candidate.isEmpty {
                        finalText = candidate
                    }
                    if let words = corrected.appliedHotwords, !words.isEmpty {
                        let preview = words.prefix(3).joined(separator: " / ")
                        self.voice.showToast("已校正术语：\(preview)")
                    }
                } catch {
                    // Fallback gracefully to the raw device transcript if the desktop endpoint is unreachable.
                }
                self.voice.isTranscribing = false
                onTranscriptReady(finalText)
            }
        }
    }

    func stopVoiceListening() {
        voice.stopListening()
    }

    func toggleSpeakMessage(id: String, text: String) {
        voice.toggleSpeak(messageId: id, rawText: text)
    }

    func onForeground() {
        if unlocked, activeHost != nil, connectionState != .connected {
            ws.reconnectNow()
        }
    }

    func handleIncomingURL(_ url: URL) {
        let raw = url.absoluteString
        if let parsed = PairingURIParser.parse(raw),
           parsed.pairingCode != nil || parsed.accessToken != nil {
            pairAndConnect(
                rawUrl: parsed.baseUrl,
                pairingCode: parsed.pairingCode ?? "",
                manualToken: parsed.accessToken ?? ""
            )
            return
        }
        if url.scheme?.lowercased() == "phasor", url.host?.lowercased() == "task" {
            let tid = url.pathComponents.dropFirst().first
            if let tid, !tid.isEmpty {
                selectTask(tid)
            }
        }
    }

    func pairFromScannedText(_ raw: String) {
        guard let parsed = PairingURIParser.parse(raw) else {
            errorBanner = "无法识别该二维码，请扫描桌面端 Phasor 配对二维码。"
            return
        }
        pairAndConnect(
            rawUrl: parsed.baseUrl,
            pairingCode: parsed.pairingCode ?? "",
            manualToken: parsed.accessToken ?? ""
        )
    }

    func pairAndConnect(
        rawUrl: String,
        pairingCode: String,
        manualToken: String,
        customName: String = ""
    ) {
        let baseUrl = PairingURIParser.normalizeBaseUrl(rawUrl)
        guard !baseUrl.isEmpty else {
            errorBanner = "请输入桌面端地址"
            return
        }
        pairingBusy = true
        errorBanner = nil

        Task {
            do {
                let health = try? await api.getHealth(baseUrl: baseUrl)
                let deviceLabel = "\(UIDevice.current.name) (iOS)"
                let token: String
                var sessionId: String?

                if !pairingCode.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty {
                    let res = try await api.exchangePairingCode(
                        baseUrl: baseUrl,
                        code: PairingURIParser.normalizeCode(pairingCode),
                        deviceName: deviceLabel
                    )
                    token = res.accessToken
                    sessionId = res.sessionId
                } else {
                    token = manualToken.trimmingCharacters(in: .whitespacesAndNewlines)
                    let status = try await api.getAuthStatus(baseUrl: baseUrl, token: token)
                    guard status.authenticated else {
                        throw PhasorAPIError(statusCode: 401, message: "访问令牌无效或已过期")
                    }
                    sessionId = status.sessionId
                }

                let displayName = customName.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty
                    ? (health?.hostname?.isEmpty == false ? health!.hostname! : baseUrl.replacingOccurrences(of: "https://", with: "").replacingOccurrences(of: "http://", with: ""))
                    : customName.trimmingCharacters(in: .whitespacesAndNewlines)

                let profile = DesktopHostProfile(
                    id: "host_\(UUID().uuidString.prefix(8))",
                    name: displayName,
                    baseUrl: baseUrl,
                    sessionId: sessionId,
                    platform: health?.platform,
                    lastConnectedAt: ISO8601DateFormatter().string(from: Date())
                )
                hosts = vault.upsertHost(profile, accessToken: token)
                activeHost = profile
                hostHealth = health
                pairingBusy = false
                unlocked = true
                connect(host: profile)
            } catch {
                pairingBusy = false
                errorBanner = error.localizedDescription
            }
        }
    }

    func selectHost(_ host: DesktopHostProfile) {
        vault.setActiveHostId(host.id)
        activeHost = host
        selectedTaskId = nil
        tasks = []
        runsByTask = [:]
        nodesByTask = [:]
        diffByTask = [:]
        approvals = []
        questions = []
        errorBanner = nil
        connect(host: host)
    }

    func removeHost(id: String) {
        let wasActive = activeHost?.id == id
        hosts = vault.removeHost(id: id)
        if wasActive {
            activeHost = hosts.first
            selectedTaskId = nil
            if let next = activeHost {
                connect(host: next)
            } else {
                ws.disconnect()
            }
        }
    }

    private func connect(host: DesktopHostProfile) {
        hadConnectedOnce = false
        ws.connect(baseUrl: host.baseUrl, accessToken: vault.token(for: host.id))
        Task { await refreshWorkspace() }
    }

    func refreshWorkspace() async {
        guard let host = activeHost else { return }
        let token = vault.token(for: host.id)
        loadingTasks = true
        do {
            async let healthTask = try? api.getHealth(baseUrl: host.baseUrl)
            async let tasksTask = api.listTasks(baseUrl: host.baseUrl, token: token)
            async let approvalsTask = (try? api.listApprovals(baseUrl: host.baseUrl, token: token)) ?? []
            async let questionsTask = (try? api.listQuestions(baseUrl: host.baseUrl, token: token)) ?? []
            async let agentsTask = (try? api.getAgents(baseUrl: host.baseUrl, token: token)) ?? []
            async let botTask = (try? api.getBotState(baseUrl: host.baseUrl, token: token)) ?? BotStateSnapshot()

            let fetchedTasks = try await tasksTask.filter { !($0.archived ?? false) }
            hostHealth = await healthTask ?? hostHealth
            tasks = fetchedTasks
            approvals = await approvalsTask.filter { $0.status == "pending" }
            questions = await questionsTask.filter { $0.status == "pending" }
            agents = await agentsTask
            botState = await botTask
            errorBanner = nil
            loadingTasks = false

            if let selectedTaskId {
                await loadTaskDetails(taskId: selectedTaskId)
            }
        } catch {
            loadingTasks = false
            if let apiErr = error as? PhasorAPIError, apiErr.statusCode == 401 {
                errorBanner = "设备会话已失效或被撤销，请重新扫码配对。"
            } else {
                errorBanner = error.localizedDescription
            }
        }
    }

    func selectTask(_ taskId: String?) {
        selectedTaskId = taskId
        if let taskId {
            Task { await loadTaskDetails(taskId: taskId) }
        }
    }

    func loadTaskDetails(taskId: String) async {
        guard let host = activeHost else { return }
        let token = vault.token(for: host.id)
        async let runsReq = (try? api.listRuns(baseUrl: host.baseUrl, token: token, taskId: taskId)) ?? []
        async let nodesReq = (try? api.getTaskTree(baseUrl: host.baseUrl, token: token, taskId: taskId)) ?? []
        async let diffReq = try? api.getTaskDiff(baseUrl: host.baseUrl, token: token, taskId: taskId)

        runsByTask[taskId] = await runsReq
        nodesByTask[taskId] = await nodesReq
        if let diff = await diffReq {
            diffByTask[taskId] = diff
        }
    }

    func createTask(
        title: String,
        repoPath: String,
        agentId: String,
        initialPrompt: String,
        description: String = "",
        useWorktree: Bool = true
    ) {
        guard let host = activeHost else { return }
        let token = vault.token(for: host.id)
        Task {
            do {
                let created = try await api.createTask(
                    baseUrl: host.baseUrl,
                    token: token,
                    input: CreateTaskRequest(
                        title: title.trimmingCharacters(in: .whitespacesAndNewlines),
                        description: description.trimmingCharacters(in: .whitespacesAndNewlines),
                        repoPath: repoPath.trimmingCharacters(in: .whitespacesAndNewlines),
                        useWorktree: useWorktree,
                        activeAgentId: agentId
                    )
                )
                tasks = [created] + tasks.filter { $0.id != created.id }
                selectedTaskId = created.id
                let prompt = initialPrompt.trimmingCharacters(in: .whitespacesAndNewlines)
                if !prompt.isEmpty {
                    sendTaskPrompt(taskId: created.id, prompt: prompt)
                } else {
                    await loadTaskDetails(taskId: created.id)
                }
            } catch {
                errorBanner = error.localizedDescription
            }
        }
    }

    func updateTaskSettings(
        taskId: String,
        activeAgentId: String? = nil,
        activeModel: String? = nil,
        executionMode: String? = nil,
        reasoningEffort: String? = nil
    ) {
        guard let host = activeHost else { return }
        let token = vault.token(for: host.id)
        Task {
            do {
                let updated = try await api.updateTaskSettings(
                    baseUrl: host.baseUrl,
                    token: token,
                    taskId: taskId,
                    input: UpdateTaskSettingsRequest(
                        activeAgentId: activeAgentId,
                        activeModel: activeModel,
                        executionMode: executionMode,
                        reasoningEffort: reasoningEffort
                    )
                )
                if let idx = tasks.firstIndex(where: { $0.id == updated.id }) {
                    tasks[idx] = updated
                }
            } catch {
                errorBanner = error.localizedDescription
            }
        }
    }

    func createSubTopic(
        parentTaskId: String,
        title: String,
        agentId: String,
        worktreeMode: String = "shared_parent",
        initialPrompt: String = ""
    ) {
        guard let host = activeHost else { return }
        let token = vault.token(for: host.id)
        let cleanTitle = title.trimmingCharacters(in: .whitespacesAndNewlines)
        let cleanPrompt = initialPrompt.trimmingCharacters(in: .whitespacesAndNewlines)
        Task {
            do {
                let sub = try await api.createSubTopic(
                    baseUrl: host.baseUrl,
                    token: token,
                    parentTaskId: parentTaskId,
                    input: CreateSubTopicRequest(
                        title: cleanTitle.isEmpty ? nil : cleanTitle,
                        subTopicKind: "worker",
                        worktreeMode: worktreeMode,
                        activeAgentId: agentId.isEmpty ? nil : agentId,
                        initialPrompt: cleanPrompt.isEmpty ? nil : cleanPrompt
                    )
                )
                tasks = [sub] + tasks.filter { $0.id != sub.id }
                selectedTaskId = sub.id
                await loadTaskDetails(taskId: sub.id)
            } catch {
                errorBanner = error.localizedDescription
            }
        }
    }

    func mergeSubTopicToParent(taskId: String, autoContinueParent: Bool = true) {
        guard let host = activeHost else { return }
        let token = vault.token(for: host.id)
        let parentId = tasks.first(where: { $0.id == taskId })?.parentTaskId
        Task {
            do {
                try await api.mergeSubTopicToParent(
                    baseUrl: host.baseUrl,
                    token: token,
                    taskId: taskId,
                    input: MergeSubTopicRequest(
                        note: nil,
                        autoContinueParent: autoContinueParent,
                        mergeGitBranch: true,
                        cleanupWorktree: false
                    )
                )
                await refreshWorkspace()
                if let parentId, !parentId.isEmpty {
                    selectTask(parentId)
                }
            } catch {
                errorBanner = error.localizedDescription
            }
        }
    }

    func followUpDelegation(taskId: String, runId: String, prompt: String) {
        guard let host = activeHost else { return }
        let clean = prompt.trimmingCharacters(in: .whitespacesAndNewlines)
        guard !clean.isEmpty else { return }
        let token = vault.token(for: host.id)
        sendingPrompt = true
        Task {
            do {
                let run = try await api.followUpDelegation(
                    baseUrl: host.baseUrl,
                    token: token,
                    runId: runId,
                    prompt: clean
                )
                var list = runsByTask[taskId] ?? []
                list.removeAll { $0.id == run.id }
                list.append(run)
                runsByTask[taskId] = list
                sendingPrompt = false
                await loadTaskDetails(taskId: taskId)
            } catch {
                sendingPrompt = false
                errorBanner = error.localizedDescription
            }
        }
    }

    func sendTaskPrompt(taskId: String, prompt: String) {
        guard let host = activeHost else { return }
        let clean = prompt.trimmingCharacters(in: .whitespacesAndNewlines)
        guard !clean.isEmpty else { return }
        let token = vault.token(for: host.id)
        sendingPrompt = true

        Task {
            do {
                let run = try await api.startRun(
                    baseUrl: host.baseUrl,
                    token: token,
                    taskId: taskId,
                    prompt: clean
                )
                var list = runsByTask[taskId] ?? []
                list.removeAll { $0.id == run.id }
                list.append(run)
                runsByTask[taskId] = list
                sendingPrompt = false
            } catch {
                sendingPrompt = false
                errorBanner = error.localizedDescription
            }
        }
    }

    func cancelActiveRun(taskId: String) {
        guard let host = activeHost,
              let run = runsByTask[taskId]?.last(where: { $0.status == "running" || $0.status == "queued" })
        else { return }
        let token = vault.token(for: host.id)
        Task {
            try? await api.cancelRun(baseUrl: host.baseUrl, token: token, runId: run.id)
        }
    }

    func resolveApproval(id: String, decision: String) {
        guard let host = activeHost else { return }
        let token = vault.token(for: host.id)
        Task {
            do {
                try await api.resolveApproval(baseUrl: host.baseUrl, token: token, approvalId: id, decision: decision)
                approvals.removeAll { $0.id == id }
            } catch {
                errorBanner = error.localizedDescription
            }
        }
    }

    func answerQuestion(id: String, answers: [String: [String]], cancelled: Bool = false) {
        guard let host = activeHost else { return }
        let token = vault.token(for: host.id)
        Task {
            do {
                try await api.answerQuestion(baseUrl: host.baseUrl, token: token, questionId: id, answers: answers, cancelled: cancelled)
                questions.removeAll { $0.id == id }
            } catch {
                errorBanner = error.localizedDescription
            }
        }
    }

    func sendBotMessage(_ text: String) {
        guard let host = activeHost else { return }
        let clean = text.trimmingCharacters(in: .whitespacesAndNewlines)
        guard !clean.isEmpty else { return }
        let token = vault.token(for: host.id)
        sendingBot = true
        Task {
            do {
                _ = try await api.chatWithBot(baseUrl: host.baseUrl, token: token, message: clean)
                sendingBot = false
            } catch {
                sendingBot = false
                errorBanner = error.localizedDescription
            }
        }
    }

    func cancelBot() {
        guard let host = activeHost else { return }
        let token = vault.token(for: host.id)
        Task {
            try? await api.cancelBot(baseUrl: host.baseUrl, token: token)
        }
    }

    private func handleWsPayload(_ data: Data) {
        guard let json = try? JSONSerialization.jsonObject(with: data) as? [String: Any],
              let eventName = json["event"] as? String,
              let payloadObj = json["payload"],
              let payloadData = try? JSONSerialization.data(withJSONObject: payloadObj)
        else { return }

        switch eventName {
        case "task.updated":
            if let task = try? decoder.decode(TaskItem.self, from: payloadData) {
                if task.archived ?? false {
                    tasks.removeAll { $0.id == task.id }
                } else if let idx = tasks.firstIndex(where: { $0.id == task.id }) {
                    tasks[idx] = task
                } else {
                    tasks.insert(task, at: 0)
                }
            }
        case "task.deleted":
            if let dict = payloadObj as? [String: Any], let id = dict["id"] as? String {
                tasks.removeAll { $0.id == id }
                if selectedTaskId == id { selectedTaskId = nil }
            }
        case "run.updated":
            if let run = try? decoder.decode(RunItem.self, from: payloadData) {
                var list = runsByTask[run.taskId] ?? []
                if let idx = list.firstIndex(where: { $0.id == run.id }) {
                    list[idx] = run
                } else {
                    list.append(run)
                }
                runsByTask[run.taskId] = list
                if run.status == "completed" && selectedTaskId == run.taskId {
                    Task { await loadTaskDetails(taskId: run.taskId) }
                }
            }
        case "node.appended":
            if let node = try? decoder.decode(EventNode.self, from: payloadData) {
                var list = nodesByTask[node.taskId] ?? []
                if let idx = list.firstIndex(where: { $0.id == node.id }) {
                    list[idx] = node
                } else {
                    list.append(node)
                }
                nodesByTask[node.taskId] = list
            }
        case "node.delta":
            if let d = try? decoder.decode(NodeDeltaPayload.self, from: payloadData) {
                var list = nodesByTask[d.taskId] ?? []
                if let idx = list.firstIndex(where: { $0.id == d.nodeId }) {
                    list[idx].content += d.delta
                } else {
                    list.append(
                        EventNode(
                            id: d.nodeId,
                            taskId: d.taskId,
                            runId: d.runId,
                            parentId: nil,
                            type: d.channel == "thought" ? "thought" : "message",
                            agentId: nil,
                            title: nil,
                            content: d.delta,
                            metaStrings: [:],
                            createdAt: nil
                        )
                    )
                }
                nodesByTask[d.taskId] = list
            }
        case "approval.requested":
            if let req = try? decoder.decode(ApprovalRequest.self, from: payloadData) {
                approvals.removeAll { $0.id == req.id }
                approvals.insert(req, at: 0)
            }
        case "approval.resolved":
            if let req = try? decoder.decode(ApprovalRequest.self, from: payloadData) {
                approvals.removeAll { $0.id == req.id }
            }
        case "question.requested":
            if let req = try? decoder.decode(UserQuestionRequest.self, from: payloadData) {
                questions.removeAll { $0.id == req.id }
                questions.insert(req, at: 0)
            }
        case "question.resolved":
            if let req = try? decoder.decode(UserQuestionRequest.self, from: payloadData) {
                questions.removeAll { $0.id == req.id }
            }
        case "bot.message":
            if let msg = try? decoder.decode(BotMessage.self, from: payloadData) {
                if let idx = botState.messages.firstIndex(where: { $0.id == msg.id }) {
                    botState.messages[idx] = msg
                } else {
                    botState.messages.append(msg)
                }
            }
        case "bot.delta":
            if let d = try? decoder.decode(BotDeltaPayload.self, from: payloadData), d.channel != "thought" {
                if let idx = botState.messages.firstIndex(where: { $0.id == d.messageId }) {
                    botState.messages[idx].content += d.delta
                } else {
                    botState.messages.append(
                        BotMessage(
                            id: d.messageId,
                            role: "assistant",
                            content: d.delta,
                            createdAt: nil,
                            status: d.done == true ? "done" : "streaming"
                        )
                    )
                }
            }
        default:
            break
        }
    }
}
