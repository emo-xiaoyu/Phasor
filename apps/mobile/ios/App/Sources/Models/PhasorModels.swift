import Foundation

public struct DesktopHostProfile: Codable, Identifiable, Hashable {
    public let id: String
    public var name: String
    public var baseUrl: String
    public var sessionId: String?
    public var platform: String?
    public var lastConnectedAt: String?

    public init(
        id: String,
        name: String,
        baseUrl: String,
        sessionId: String? = nil,
        platform: String? = nil,
        lastConnectedAt: String? = nil
    ) {
        self.id = id
        self.name = name
        self.baseUrl = baseUrl
        self.sessionId = sessionId
        self.platform = platform
        self.lastConnectedAt = lastConnectedAt
    }
}

public struct HealthResponse: Codable {
    public let ok: Bool
    public let service: String
    public let host: String?
    public let port: Int?
    public let platform: String?
    public let hostname: String?
    public let activeRunsCount: Int?
}

public struct AuthStatusResponse: Codable {
    public let authenticated: Bool
    public let requireAccessToken: Bool
    public let allowLanAccess: Bool
    public let remoteAccessAvailable: Bool?
    public let isLoopback: Bool
    public let sessionId: String?
    public let deviceName: String?
}

public struct PairExchangeRequest: Codable {
    public let code: String
    public let deviceName: String
}

public struct PairExchangeResponse: Codable {
    public let ok: Bool
    public let accessToken: String
    public let sessionId: String?
    public let deviceName: String?
    public let pairedAt: String
}

public struct WsTicketResponse: Codable {
    public let ticket: String
    public let expiresAt: String
    public let ttlSec: Int
}

public struct AgentModelOption: Codable, Identifiable, Hashable {
    public let id: String
    public let label: String?
    public let description: String?
    public let isDefault: Bool?
    public let supportedEfforts: [String]?
}

public struct AgentDetection: Codable, Identifiable, Hashable {
    public let id: String
    public let label: String
    public let available: Bool
    public let defaultModel: String?
    public let models: [AgentModelOption]?
    public let authStatus: String?
}

public struct TaskItem: Codable, Identifiable, Hashable {
    public let id: String
    public var title: String
    public var description: String?
    public var repoPath: String?
    public var branchName: String?
    public var worktreePath: String?
    public var status: String
    public var activeAgentId: String
    public var activeModel: String?
    public var executionMode: String?
    public var reasoningEffort: String?
    public var priority: String?
    public var parentTaskId: String?
    public var subTopicKind: String?
    public var worktreeMode: String?
    public var archived: Bool?
    public var pinned: Bool?
    public var createdAt: String?
    public var updatedAt: String?
}

public struct CreateTaskRequest: Codable {
    public let title: String
    public let description: String
    public let repoPath: String
    public let useWorktree: Bool
    public let activeAgentId: String
}

public struct UpdateTaskSettingsRequest: Encodable {
    public let status: String?
    public let activeAgentId: String?
    public let activeModel: String?
    public let executionMode: String?
    public let reasoningEffort: String?

    public init(
        status: String? = nil,
        activeAgentId: String? = nil,
        activeModel: String? = nil,
        executionMode: String? = nil,
        reasoningEffort: String? = nil
    ) {
        self.status = status
        self.activeAgentId = activeAgentId
        self.activeModel = activeModel
        self.executionMode = executionMode
        self.reasoningEffort = reasoningEffort
    }
}

public struct CreateSubTopicRequest: Encodable {
    public let title: String?
    public let subTopicKind: String
    public let worktreeMode: String
    public let activeAgentId: String?
    public let initialPrompt: String?
}

public struct MergeSubTopicRequest: Encodable {
    public let note: String?
    public let autoContinueParent: Bool
    public let mergeGitBranch: Bool
    public let cleanupWorktree: Bool
}

public struct FollowUpDelegationRequest: Encodable {
    public let prompt: String
}

public struct RunItem: Codable, Identifiable, Hashable {
    public let id: String
    public let taskId: String
    public let agentId: String
    public let model: String?
    public let prompt: String?
    public var status: String
    public let errorMessage: String?
    public let startedAt: String?
    public let endedAt: String?
}

public struct StartRunRequest: Codable {
    public let prompt: String
    public let agentId: String?
}

private struct AnyPrimitiveValue: Decodable {
    let stringValue: String?

    init(from decoder: Decoder) throws {
        let container = try decoder.singleValueContainer()
        if let s = try? container.decode(String.self) {
            self.stringValue = s
        } else if let b = try? container.decode(Bool.self) {
            self.stringValue = b ? "true" : "false"
        } else if let i = try? container.decode(Int.self) {
            self.stringValue = String(i)
        } else if let d = try? container.decode(Double.self) {
            self.stringValue = String(d)
        } else {
            self.stringValue = nil
        }
    }
}

public struct EventNode: Codable, Identifiable, Hashable {
    public let id: String
    public let taskId: String
    public let runId: String
    public let parentId: String?
    public let type: String
    public let agentId: String?
    public let title: String?
    public var content: String
    public let metaStrings: [String: String]
    public let createdAt: String?

    enum CodingKeys: String, CodingKey {
        case id, taskId, runId, parentId, type, agentId, title, content, meta, createdAt
    }

    public init(
        id: String,
        taskId: String,
        runId: String,
        parentId: String? = nil,
        type: String,
        agentId: String? = nil,
        title: String? = nil,
        content: String,
        metaStrings: [String: String] = [:],
        createdAt: String? = nil
    ) {
        self.id = id
        self.taskId = taskId
        self.runId = runId
        self.parentId = parentId
        self.type = type
        self.agentId = agentId
        self.title = title
        self.content = content
        self.metaStrings = metaStrings
        self.createdAt = createdAt
    }

    public init(from decoder: Decoder) throws {
        let c = try decoder.container(keyedBy: CodingKeys.self)
        id = try c.decode(String.self, forKey: .id)
        taskId = try c.decode(String.self, forKey: .taskId)
        runId = try c.decode(String.self, forKey: .runId)
        parentId = try c.decodeIfPresent(String.self, forKey: .parentId)
        type = try c.decode(String.self, forKey: .type)
        agentId = try c.decodeIfPresent(String.self, forKey: .agentId)
        title = try c.decodeIfPresent(String.self, forKey: .title)
        content = try c.decodeIfPresent(String.self, forKey: .content) ?? ""
        createdAt = try c.decodeIfPresent(String.self, forKey: .createdAt)

        if let rawMeta = try? c.decodeIfPresent([String: AnyPrimitiveValue].self, forKey: .meta) {
            var extracted: [String: String] = [:]
            for (k, v) in rawMeta {
                if let sv = v.stringValue { extracted[k] = sv }
            }
            metaStrings = extracted
        } else {
            metaStrings = [:]
        }
    }

    public func encode(to encoder: Encoder) throws {
        var c = encoder.container(keyedBy: CodingKeys.self)
        try c.encode(id, forKey: .id)
        try c.encode(taskId, forKey: .taskId)
        try c.encode(runId, forKey: .runId)
        try c.encodeIfPresent(parentId, forKey: .parentId)
        try c.encode(type, forKey: .type)
        try c.encodeIfPresent(agentId, forKey: .agentId)
        try c.encodeIfPresent(title, forKey: .title)
        try c.encode(content, forKey: .content)
        try c.encodeIfPresent(createdAt, forKey: .createdAt)
    }
}

public struct NodeDeltaPayload: Codable {
    public let taskId: String
    public let runId: String
    public let nodeId: String
    public let delta: String
    public let channel: String?
    public let done: Bool?
}

public struct ApprovalOption: Codable, Identifiable, Hashable {
    public let optionId: String?
    public let rawId: String?
    public let label: String
    public let kind: String

    public var id: String { optionId ?? rawId ?? label }

    enum CodingKeys: String, CodingKey {
        case optionId
        case rawId = "id"
        case label
        case kind
    }
}

public struct ApprovalRequest: Codable, Identifiable, Hashable {
    public let id: String
    public let taskId: String
    public let runId: String
    public let agentId: String
    public let title: String
    public let description: String?
    public let toolName: String?
    public let options: [ApprovalOption]?
    public let status: String
    public let createdAt: String?
}

public struct ResolveApprovalRequest: Codable {
    public let decision: String
    public let optionId: String?
}

public struct UserQuestionOption: Codable, Hashable {
    public let label: String
    public let description: String?
    public let recommended: Bool?
}

public struct UserQuestionItem: Codable, Hashable {
    public let id: String?
    public let header: String?
    public let question: String
    public let multiSelect: Bool?
    public let options: [UserQuestionOption]?
}

public struct UserQuestionRequest: Codable, Identifiable, Hashable {
    public let id: String
    public let taskId: String
    public let runId: String?
    public let agentId: String?
    public let title: String?
    public let questions: [UserQuestionItem]
    public let status: String
    public let createdAt: String?
}

public struct ResolveUserQuestionRequest: Codable {
    public let answers: [String: [String]]
    public let cancelled: Bool
}

public struct DiffResponse: Codable {
    public let taskId: String
    public let branchName: String?
    public let worktreePath: String?
    public let stat: String?
    public let diff: String
    public let changedFiles: [String]
}

public struct BotRuntimeStatus: Codable {
    public var enabled: Bool?
    public var busy: Bool?
}

public struct BotMessage: Codable, Identifiable, Hashable {
    public let id: String
    public let role: String
    public var content: String
    public let createdAt: String?
    public var status: String?
}

public struct BotStateSnapshot: Codable {
    public var status: BotRuntimeStatus?
    public var messages: [BotMessage]

    public init(status: BotRuntimeStatus? = nil, messages: [BotMessage] = []) {
        self.status = status
        self.messages = messages
    }
}

public struct BotChatRequest: Codable {
    public let message: String
    public let source: String
}

public struct BotDeltaPayload: Codable {
    public let messageId: String
    public let delta: String
    public let channel: String?
    public let done: Bool?
}

public struct VoiceCorrectRequest: Encodable {
    public let text: String
    public let taskId: String?

    public init(text: String, taskId: String? = nil) {
        self.text = text
        self.taskId = taskId
    }
}

public struct VoiceCorrectResponse: Decodable {
    public let text: String?
    public let appliedHotwords: [String]?
}

public enum ConnectionState: String {
    case disconnected
    case connecting
    case connected
    case reconnecting
}
