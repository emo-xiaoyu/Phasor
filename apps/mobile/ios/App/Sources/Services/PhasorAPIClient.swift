import Foundation

public struct PhasorAPIError: LocalizedError {
    public let statusCode: Int
    public let message: String

    public var errorDescription: String? {
        message.isEmpty ? "HTTP \(statusCode)" : message
    }
}

final class PhasorAPIClient {
    private let session: URLSession
    private let decoder = JSONDecoder()
    private let encoder = JSONEncoder()

    init() {
        let config = URLSessionConfiguration.default
        config.timeoutIntervalForRequest = 20
        config.timeoutIntervalForResource = 45
        self.session = URLSession(configuration: config)
    }

    func getHealth(baseUrl: String) async throws -> HealthResponse {
        try await request(baseUrl: baseUrl, token: "", path: "/api/health")
    }

    func getAuthStatus(baseUrl: String, token: String) async throws -> AuthStatusResponse {
        try await request(baseUrl: baseUrl, token: token, path: "/api/auth/status")
    }

    func exchangePairingCode(
        baseUrl: String,
        code: String,
        deviceName: String
    ) async throws -> PairExchangeResponse {
        try await request(
            baseUrl: baseUrl,
            token: "",
            path: "/api/auth/pair/exchange",
            method: "POST",
            body: PairExchangeRequest(code: code, deviceName: deviceName)
        )
    }

    func createWsTicket(baseUrl: String, token: String) async throws -> WsTicketResponse {
        try await request(
            baseUrl: baseUrl,
            token: token,
            path: "/api/auth/ws-ticket",
            method: "POST"
        )
    }

    func listTasks(baseUrl: String, token: String) async throws -> [TaskItem] {
        try await request(baseUrl: baseUrl, token: token, path: "/api/tasks")
    }

    func createTask(baseUrl: String, token: String, input: CreateTaskRequest) async throws -> TaskItem {
        try await request(baseUrl: baseUrl, token: token, path: "/api/tasks", method: "POST", body: input)
    }

    func updateTaskSettings(
        baseUrl: String,
        token: String,
        taskId: String,
        input: UpdateTaskSettingsRequest
    ) async throws -> TaskItem {
        try await request(baseUrl: baseUrl, token: token, path: "/api/tasks/\(taskId)", method: "PATCH", body: input)
    }

    func createSubTopic(
        baseUrl: String,
        token: String,
        parentTaskId: String,
        input: CreateSubTopicRequest
    ) async throws -> TaskItem {
        try await request(baseUrl: baseUrl, token: token, path: "/api/tasks/\(parentTaskId)/subtopics", method: "POST", body: input)
    }

    func mergeSubTopicToParent(
        baseUrl: String,
        token: String,
        taskId: String,
        input: MergeSubTopicRequest
    ) async throws {
        try await requestVoid(baseUrl: baseUrl, token: token, path: "/api/tasks/\(taskId)/merge-to-parent", method: "POST", body: input)
    }

    func followUpDelegation(
        baseUrl: String,
        token: String,
        runId: String,
        prompt: String
    ) async throws -> RunItem {
        try await request(
            baseUrl: baseUrl,
            token: token,
            path: "/api/runs/\(runId)/follow-up",
            method: "POST",
            body: FollowUpDelegationRequest(prompt: prompt)
        )
    }

    func listRuns(baseUrl: String, token: String, taskId: String) async throws -> [RunItem] {
        try await request(baseUrl: baseUrl, token: token, path: "/api/tasks/\(taskId)/runs")
    }

    func startRun(
        baseUrl: String,
        token: String,
        taskId: String,
        prompt: String,
        agentId: String? = nil
    ) async throws -> RunItem {
        try await request(
            baseUrl: baseUrl,
            token: token,
            path: "/api/tasks/\(taskId)/runs",
            method: "POST",
            body: StartRunRequest(prompt: prompt, agentId: agentId)
        )
    }

    func cancelRun(baseUrl: String, token: String, runId: String) async throws {
        try await requestVoid(baseUrl: baseUrl, token: token, path: "/api/runs/\(runId)/cancel", method: "POST")
    }

    func getTaskTree(baseUrl: String, token: String, taskId: String) async throws -> [EventNode] {
        try await request(baseUrl: baseUrl, token: token, path: "/api/tasks/\(taskId)/tree")
    }

    func getTaskDiff(baseUrl: String, token: String, taskId: String) async throws -> DiffResponse {
        try await request(baseUrl: baseUrl, token: token, path: "/api/tasks/\(taskId)/diff")
    }

    func listApprovals(baseUrl: String, token: String) async throws -> [ApprovalRequest] {
        try await request(baseUrl: baseUrl, token: token, path: "/api/approvals")
    }

    func resolveApproval(
        baseUrl: String,
        token: String,
        approvalId: String,
        decision: String,
        optionId: String? = nil
    ) async throws {
        try await requestVoid(
            baseUrl: baseUrl,
            token: token,
            path: "/api/approvals/\(approvalId)/resolve",
            method: "POST",
            body: ResolveApprovalRequest(decision: decision, optionId: optionId)
        )
    }

    func listQuestions(baseUrl: String, token: String) async throws -> [UserQuestionRequest] {
        try await request(baseUrl: baseUrl, token: token, path: "/api/questions")
    }

    func answerQuestion(
        baseUrl: String,
        token: String,
        questionId: String,
        answers: [String: [String]],
        cancelled: Bool = false
    ) async throws {
        try await requestVoid(
            baseUrl: baseUrl,
            token: token,
            path: "/api/questions/\(questionId)/answer",
            method: "POST",
            body: ResolveUserQuestionRequest(answers: answers, cancelled: cancelled)
        )
    }

    func getBrowserActivity(baseUrl: String, token: String, taskId: String? = nil) async throws -> BrowserActivityState {
        let query = (taskId?.isEmpty == false) ? "?taskId=\(taskId!)" : ""
        return try await request(baseUrl: baseUrl, token: token, path: "/api/browser/activity\(query)")
    }

    func stopBrowserActivity(baseUrl: String, token: String, taskId: String? = nil) async throws -> BrowserActivityState {
        try await request(
            baseUrl: baseUrl,
            token: token,
            path: "/api/browser/activity/stop",
            method: "POST",
            body: BrowserStopRequest(taskId: taskId)
        )
    }

    func listBrowserOriginApprovals(
        baseUrl: String,
        token: String,
        taskId: String? = nil
    ) async throws -> [BrowserOriginApprovalRequest] {
        let query = (taskId?.isEmpty == false) ? "?taskId=\(taskId!)" : ""
        return try await request(baseUrl: baseUrl, token: token, path: "/api/browser/origin-approvals\(query)")
    }

    func decideBrowserOriginApproval(
        baseUrl: String,
        token: String,
        requestId: String,
        decision: String
    ) async throws {
        try await requestVoid(
            baseUrl: baseUrl,
            token: token,
            path: "/api/browser/origin-approvals/\(requestId)/decide",
            method: "POST",
            body: BrowserOriginDecisionRequest(decision: decision)
        )
    }

    func getAgents(baseUrl: String, token: String) async throws -> [AgentDetection] {
        try await request(baseUrl: baseUrl, token: token, path: "/api/agents")
    }

    func getInstalledPlugins(baseUrl: String, token: String) async throws -> MobileInstalledPluginsResponse {
        try await request(baseUrl: baseUrl, token: token, path: "/api/plugins")
    }

    func getPluginMarketplace(
        baseUrl: String,
        token: String,
        refresh: Bool = false
    ) async throws -> MobileMarketplaceRegistry {
        try await request(
            baseUrl: baseUrl,
            token: token,
            path: refresh ? "/api/plugins/marketplace?refresh=1" : "/api/plugins/marketplace"
        )
    }

    func installMarketplacePlugin(
        baseUrl: String,
        token: String,
        pluginId: String
    ) async throws -> MobileRuntimePlugin {
        try await request(
            baseUrl: baseUrl,
            token: token,
            path: "/api/plugins/install",
            method: "POST",
            body: MobileInstallPluginRequest(marketplaceId: pluginId, trustPermissions: true)
        )
    }

    func updatePluginState(
        baseUrl: String,
        token: String,
        pluginId: String,
        input: MobileUpdatePluginStateRequest
    ) async throws -> MobileRuntimePlugin {
        let encoded = pluginId.addingPercentEncoding(withAllowedCharacters: .urlPathAllowed) ?? pluginId
        return try await request(
            baseUrl: baseUrl,
            token: token,
            path: "/api/plugins/\(encoded)",
            method: "PATCH",
            body: input
        )
    }

    func uninstallPlugin(baseUrl: String, token: String, pluginId: String) async throws {
        let encoded = pluginId.addingPercentEncoding(withAllowedCharacters: .urlPathAllowed) ?? pluginId
        let req = try buildRequest(baseUrl: baseUrl, token: token, path: "/api/plugins/\(encoded)", method: "DELETE", bodyData: nil)
        let (data, response) = try await session.data(for: req)
        try validateResponse(response, data: data)
    }

    func syncTaskPlugin(
        baseUrl: String,
        token: String,
        pluginId: String
    ) async throws -> MobileSyncPluginResponse {
        let encoded = pluginId.addingPercentEncoding(withAllowedCharacters: .urlPathAllowed) ?? pluginId
        let req = try buildRequest(
            baseUrl: baseUrl,
            token: token,
            path: "/api/plugins/\(encoded)/sync",
            method: "POST",
            bodyData: "{}".data(using: .utf8)
        )
        let (data, response) = try await session.data(for: req)
        try validateResponse(response, data: data)
        return try decoder.decode(MobileSyncPluginResponse.self, from: data)
    }

    func getBotState(baseUrl: String, token: String) async throws -> BotStateSnapshot {
        try await request(baseUrl: baseUrl, token: token, path: "/api/bot/state")
    }

    func chatWithBot(baseUrl: String, token: String, message: String) async throws -> BotMessage {
        try await request(
            baseUrl: baseUrl,
            token: token,
            path: "/api/bot/chat",
            method: "POST",
            body: BotChatRequest(message: message, source: "mobile")
        )
    }

    func cancelBot(baseUrl: String, token: String) async throws {
        try await requestVoid(baseUrl: baseUrl, token: token, path: "/api/bot/cancel", method: "POST")
    }

    func correctVoiceText(
        baseUrl: String,
        token: String,
        text: String,
        taskId: String? = nil
    ) async throws -> VoiceCorrectResponse {
        try await request(
            baseUrl: baseUrl,
            token: token,
            path: "/api/voice/correct",
            method: "POST",
            body: VoiceCorrectRequest(text: text, taskId: taskId)
        )
    }

    private func buildRequest(
        baseUrl: String,
        token: String,
        path: String,
        method: String,
        bodyData: Data?
    ) throws -> URLRequest {
        let trimmedBase = baseUrl.trimmingCharacters(in: CharacterSet(charactersIn: "/"))
        guard let url = URL(string: "\(trimmedBase)\(path)") else {
            throw PhasorAPIError(statusCode: 0, message: "无效的桌面端地址：\(baseUrl)")
        }
        var req = URLRequest(url: url)
        req.httpMethod = method
        req.setValue("application/json", forHTTPHeaderField: "Accept")
        if !token.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty {
            req.setValue("Bearer \(token.trimmingCharacters(in: .whitespacesAndNewlines))", forHTTPHeaderField: "Authorization")
        }
        if let bodyData {
            req.setValue("application/json", forHTTPHeaderField: "Content-Type")
            req.httpBody = bodyData
        }
        return req
    }

    private func request<T: Decodable>(
        baseUrl: String,
        token: String,
        path: String,
        method: String = "GET"
    ) async throws -> T {
        let req = try buildRequest(baseUrl: baseUrl, token: token, path: path, method: method, bodyData: nil)
        let (data, response) = try await session.data(for: req)
        try validateResponse(response, data: data)
        return try decoder.decode(T.self, from: data)
    }

    private func request<B: Encodable, T: Decodable>(
        baseUrl: String,
        token: String,
        path: String,
        method: String,
        body: B
    ) async throws -> T {
        let bodyData = try encoder.encode(body)
        let req = try buildRequest(baseUrl: baseUrl, token: token, path: path, method: method, bodyData: bodyData)
        let (data, response) = try await session.data(for: req)
        try validateResponse(response, data: data)
        return try decoder.decode(T.self, from: data)
    }

    private func requestVoid(
        baseUrl: String,
        token: String,
        path: String,
        method: String
    ) async throws {
        let req = try buildRequest(baseUrl: baseUrl, token: token, path: path, method: method, bodyData: "{}".data(using: .utf8))
        let (data, response) = try await session.data(for: req)
        try validateResponse(response, data: data)
    }

    private func requestVoid<B: Encodable>(
        baseUrl: String,
        token: String,
        path: String,
        method: String,
        body: B
    ) async throws {
        let bodyData = try encoder.encode(body)
        let req = try buildRequest(baseUrl: baseUrl, token: token, path: path, method: method, bodyData: bodyData)
        let (data, response) = try await session.data(for: req)
        try validateResponse(response, data: data)
    }

    private func validateResponse(_ response: URLResponse, data: Data) throws {
        guard let http = response as? HTTPURLResponse else { return }
        guard (200...299).contains(http.statusCode) else {
            let text = String(data: data, encoding: .utf8) ?? "HTTP \(http.statusCode)"
            throw PhasorAPIError(statusCode: http.statusCode, message: text)
        }
    }
}
