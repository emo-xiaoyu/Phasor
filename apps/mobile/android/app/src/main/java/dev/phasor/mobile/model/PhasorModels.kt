package dev.phasor.mobile.model

import kotlinx.serialization.Serializable
import kotlinx.serialization.json.JsonElement
import kotlinx.serialization.json.JsonObject

@Serializable
data class DesktopHostProfile(
    val id: String,
    val name: String,
    val baseUrl: String,
    val accessToken: String,
    val sessionId: String? = null,
    val platform: String? = null,
    val lastConnectedAt: String? = null
)

@Serializable
data class HealthResponse(
    val ok: Boolean = false,
    val service: String = "",
    val host: String = "",
    val port: Int = 4318,
    val platform: String = "",
    val hostname: String = "",
    val activeRunsCount: Int = 0
)

@Serializable
data class AuthStatusResponse(
    val authenticated: Boolean = false,
    val requireAccessToken: Boolean = true,
    val allowLanAccess: Boolean = false,
    val remoteAccessAvailable: Boolean = false,
    val isLoopback: Boolean = false,
    val sessionId: String? = null,
    val deviceName: String? = null
)

@Serializable
data class PairExchangeRequest(
    val code: String,
    val deviceName: String
)

@Serializable
data class PairExchangeResponse(
    val ok: Boolean = false,
    val accessToken: String = "",
    val sessionId: String? = null,
    val deviceName: String? = null,
    val pairedAt: String = ""
)

@Serializable
data class WsTicketResponse(
    val ticket: String = "",
    val expiresAt: String = "",
    val ttlSec: Int = 30
)

@Serializable
data class AgentModelOption(
    val id: String,
    val label: String = "",
    val description: String? = null,
    val isDefault: Boolean = false,
    val supportedEfforts: List<String> = emptyList()
)

@Serializable
data class AgentDetection(
    val id: String,
    val label: String,
    val available: Boolean = false,
    val defaultModel: String? = null,
    val models: List<AgentModelOption> = emptyList(),
    val authStatus: String? = null,
    val iconSvg: String? = null,
    val accentColor: String? = null
)

@Serializable
data class TaskItem(
    val id: String,
    val title: String,
    val description: String = "",
    val repoPath: String = "",
    val branchName: String = "",
    val worktreePath: String = "",
    val status: String = "todo",
    val activeAgentId: String = "simulator",
    val activeModel: String? = null,
    val executionMode: String = "full-auto",
    val reasoningEffort: String? = null,
    val priority: String = "normal",
    val parentTaskId: String? = null,
    val subTopicKind: String? = null,
    val worktreeMode: String = "shared_parent",
    val archived: Boolean = false,
    val pinned: Boolean = false,
    val createdAt: String = "",
    val updatedAt: String = ""
)

@Serializable
data class CreateTaskRequest(
    val title: String,
    val description: String = "",
    val repoPath: String,
    val useWorktree: Boolean = true,
    val activeAgentId: String = "claude"
)

@Serializable
data class UpdateTaskStatusRequest(
    val status: String
)

@Serializable
data class UpdateTaskSettingsRequest(
    val status: String? = null,
    val activeAgentId: String? = null,
    val activeModel: String? = null,
    val executionMode: String? = null,
    val reasoningEffort: String? = null
)

@Serializable
data class CreateSubTopicRequest(
    val title: String? = null,
    val subTopicKind: String = "worker",
    val worktreeMode: String = "shared_parent",
    val activeAgentId: String? = null,
    val initialPrompt: String? = null
)

@Serializable
data class MergeSubTopicRequest(
    val note: String? = null,
    val autoContinueParent: Boolean = true,
    val mergeGitBranch: Boolean = true,
    val cleanupWorktree: Boolean = false
)

@Serializable
data class FollowUpDelegationRequest(
    val prompt: String
)

@Serializable
data class RunItem(
    val id: String,
    val taskId: String,
    val agentId: String,
    val model: String? = null,
    val prompt: String = "",
    val status: String = "running",
    val errorMessage: String? = null,
    val startedAt: String = "",
    val endedAt: String? = null
)

@Serializable
data class StartRunRequest(
    val prompt: String,
    val agentId: String? = null
)

@Serializable
data class EventNode(
    val id: String,
    val taskId: String,
    val runId: String,
    val parentId: String? = null,
    val type: String,
    val agentId: String = "",
    val title: String = "",
    val content: String = "",
    val meta: JsonObject = JsonObject(emptyMap()),
    val createdAt: String = ""
)

@Serializable
data class NodeDeltaPayload(
    val taskId: String,
    val runId: String,
    val nodeId: String,
    val delta: String,
    val channel: String? = null,
    val done: Boolean = false
)

@Serializable
data class ApprovalOption(
    val id: String = "",
    val optionId: String = "",
    val label: String = "",
    val kind: String = ""
)

@Serializable
data class ApprovalRequest(
    val id: String,
    val taskId: String,
    val runId: String,
    val agentId: String,
    val title: String,
    val description: String = "",
    val toolName: String? = null,
    val options: List<ApprovalOption> = emptyList(),
    val status: String = "pending",
    val createdAt: String = ""
)

@Serializable
data class ResolveApprovalRequest(
    val decision: String,
    val optionId: String? = null
)

@Serializable
data class UserQuestionOption(
    val label: String,
    val description: String? = null,
    val recommended: Boolean = false
)

@Serializable
data class UserQuestionItem(
    val id: String? = null,
    val header: String? = null,
    val question: String,
    val multiSelect: Boolean = false,
    val options: List<UserQuestionOption> = emptyList()
)

@Serializable
data class UserQuestionRequest(
    val id: String,
    val taskId: String,
    val runId: String? = null,
    val agentId: String = "",
    val title: String = "",
    val questions: List<UserQuestionItem> = emptyList(),
    val status: String = "pending",
    val createdAt: String = ""
)

@Serializable
data class ResolveUserQuestionRequest(
    val answers: Map<String, List<String>>,
    val cancelled: Boolean = false
)

@Serializable
data class DiffResponse(
    val taskId: String,
    val branchName: String = "",
    val worktreePath: String = "",
    val stat: String = "",
    val diff: String = "",
    val changedFiles: List<String> = emptyList()
)

@Serializable
data class BotRuntimeStatus(
    val enabled: Boolean = false,
    val busy: Boolean = false
)

@Serializable
data class BotMessage(
    val id: String,
    val role: String,
    val content: String = "",
    val createdAt: String = "",
    val status: String = "done"
)

@Serializable
data class BotStateSnapshot(
    val status: BotRuntimeStatus = BotRuntimeStatus(),
    val messages: List<BotMessage> = emptyList()
)

@Serializable
data class BotChatRequest(
    val message: String,
    val source: String = "mobile"
)

@Serializable
data class BotDeltaPayload(
    val messageId: String,
    val delta: String,
    val channel: String? = null,
    val done: Boolean = false
)

@Serializable
data class WsEnvelope(
    val event: String,
    val payload: JsonElement
)

@Serializable
data class VoiceCorrectRequest(
    val text: String,
    val taskId: String? = null
)

@Serializable
data class VoiceCorrectResponse(
    val text: String = "",
    val appliedHotwords: List<String> = emptyList()
)

@Serializable
data class VoiceTranscribeRequest(
    val audioBase64: String,
    val mimeType: String = "audio/mp4",
    val language: String = "zh-CN",
    val taskId: String? = null
)

@Serializable
data class VoiceTranscribeResponse(
    val text: String = "",
    val rawText: String = "",
    val engine: String = "",
    val appliedHotwords: List<String> = emptyList()
)

@Serializable
data class LocalizedPluginText(
    val zh: String = "",
    val en: String = ""
) {
    fun pick(preferZh: Boolean = true): String =
        if (preferZh) zh.ifBlank { en } else en.ifBlank { zh }
}

@Serializable
data class PluginConfigOptionItem(
    val value: String = "",
    val label: LocalizedPluginText = LocalizedPluginText()
)

@Serializable
data class PluginConfigFieldItem(
    val key: String = "",
    val label: LocalizedPluginText = LocalizedPluginText(),
    val description: LocalizedPluginText? = null,
    val type: String = "string",
    val required: Boolean = false,
    val secret: Boolean = false,
    val placeholder: String = "",
    val defaultValue: String = "",
    val options: List<PluginConfigOptionItem> = emptyList()
)

@Serializable
data class MobilePluginContributionsSummary(
    val taskSources: List<JsonElement> = emptyList(),
    val mcpTools: List<JsonElement> = emptyList(),
    val skills: List<JsonElement> = emptyList(),
    val uiPanels: List<JsonElement> = emptyList()
)

@Serializable
data class MobilePluginAuthor(
    val name: String = "",
    val github: String? = null,
    val url: String? = null
)

@Serializable
data class MobilePluginManifest(
    val id: String = "",
    val version: String = "1.0.0",
    val name: LocalizedPluginText = LocalizedPluginText(),
    val description: LocalizedPluginText = LocalizedPluginText(),
    val author: MobilePluginAuthor = MobilePluginAuthor(),
    val categories: List<String> = emptyList(),
    val permissions: List<String> = emptyList(),
    val configSchema: List<PluginConfigFieldItem> = emptyList(),
    val contributes: MobilePluginContributionsSummary = MobilePluginContributionsSummary()
)

@Serializable
data class MobileRuntimePlugin(
    val id: String,
    val source: String = "marketplace",
    val installDir: String = "",
    val enabled: Boolean = true,
    val trusted: Boolean = true,
    val status: String = "active",
    val lastError: String? = null,
    val manifest: MobilePluginManifest = MobilePluginManifest(),
    val config: Map<String, String> = emptyMap()
)

@Serializable
data class MobileInstalledPluginsResponse(
    val pluginsDir: String = "",
    val plugins: List<MobileRuntimePlugin> = emptyList()
)

@Serializable
data class MobileMarketplaceEntry(
    val id: String,
    val version: String = "1.0.0",
    val name: LocalizedPluginText = LocalizedPluginText(),
    val description: LocalizedPluginText = LocalizedPluginText(),
    val author: MobilePluginAuthor = MobilePluginAuthor(),
    val verified: Boolean = false,
    val categories: List<String> = emptyList(),
    val permissions: List<String> = emptyList()
)

@Serializable
data class MobileMarketplaceRegistry(
    val registryVersion: Int = 1,
    val updatedAt: String = "",
    val plugins: List<MobileMarketplaceEntry> = emptyList()
)

@Serializable
data class MobileInstallPluginRequest(
    val marketplaceId: String,
    val trustPermissions: Boolean = true
)

@Serializable
data class MobileUpdatePluginStateRequest(
    val enabled: Boolean? = null,
    val trusted: Boolean? = null,
    val config: Map<String, String>? = null
)

@Serializable
data class MobileSyncPluginResponse(
    val ok: Boolean = false,
    val importedCount: Int = 0,
    val detail: String = ""
)

@Serializable
data class BrowserActivityState(
    val taskId: String = "",
    val tabId: String? = null,
    val status: String = "idle",
    val agentId: String? = null,
    val model: String? = null,
    val actionLabel: String? = null,
    val stepCount: Int = 0,
    val startedAt: String? = null,
    val updatedAt: String = "",
    val subagentRunId: String? = null
) {
    val isActive: Boolean
        get() = status == "running" || status == "waiting_origin"
}

@Serializable
data class BrowserOriginApprovalRequest(
    val requestId: String,
    val taskId: String = "",
    val origin: String,
    val url: String = "",
    val reason: String = "",
    val createdAt: String = ""
)

@Serializable
data class BrowserOriginApprovalResolved(
    val requestId: String,
    val taskId: String = "",
    val origin: String = "",
    val decision: String = ""
)

@Serializable
data class BrowserStopRequest(
    val taskId: String? = null
)

@Serializable
data class BrowserOriginDecisionRequest(
    val decision: String
)

enum class ConnectionState {
    DISCONNECTED,
    CONNECTING,
    CONNECTED,
    RECONNECTING
}
