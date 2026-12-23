package dev.phasor.mobile.data

import dev.phasor.mobile.model.*
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import kotlinx.serialization.ExperimentalSerializationApi
import kotlinx.serialization.encodeToString
import kotlinx.serialization.json.Json
import okhttp3.MediaType.Companion.toMediaType
import okhttp3.OkHttpClient
import okhttp3.Request
import okhttp3.RequestBody.Companion.toRequestBody
import java.io.IOException
import java.util.concurrent.TimeUnit

class PhasorApiException(val statusCode: Int, message: String) : IOException(message)

class PhasorApiClient(
    private val okHttp: OkHttpClient = OkHttpClient.Builder()
        .connectTimeout(12, TimeUnit.SECONDS)
        .readTimeout(30, TimeUnit.SECONDS)
        .writeTimeout(20, TimeUnit.SECONDS)
        .pingInterval(25, TimeUnit.SECONDS)
        .build()
) {
    val json = Json {
        ignoreUnknownKeys = true
        encodeDefaults = true
        isLenient = true
    }

    @OptIn(ExperimentalSerializationApi::class)
    private val sparseJson = Json {
        ignoreUnknownKeys = true
        encodeDefaults = false
        explicitNulls = false
        isLenient = true
    }

    private val jsonMediaType = "application/json; charset=utf-8".toMediaType()

    fun httpClient(): OkHttpClient = okHttp

    suspend fun getHealth(baseUrl: String): HealthResponse =
        get(baseUrl, "", "/api/health")

    suspend fun getAuthStatus(baseUrl: String, token: String): AuthStatusResponse =
        get(baseUrl, token, "/api/auth/status")

    suspend fun exchangePairingCode(
        baseUrl: String,
        code: String,
        deviceName: String
    ): PairExchangeResponse = post(
        baseUrl = baseUrl,
        token = "",
        path = "/api/auth/pair/exchange",
        body = PairExchangeRequest(code = code, deviceName = deviceName)
    )

    suspend fun createWsTicket(baseUrl: String, token: String): WsTicketResponse =
        postEmpty(baseUrl, token, "/api/auth/ws-ticket")

    suspend fun listTasks(baseUrl: String, token: String): List<TaskItem> =
        get(baseUrl, token, "/api/tasks")

    suspend fun createTask(baseUrl: String, token: String, input: CreateTaskRequest): TaskItem =
        post(baseUrl, token, "/api/tasks", input)

    suspend fun updateTaskStatus(
        baseUrl: String,
        token: String,
        taskId: String,
        status: String
    ): TaskItem = patch(baseUrl, token, "/api/tasks/$taskId", UpdateTaskStatusRequest(status))

    suspend fun updateTaskSettings(
        baseUrl: String,
        token: String,
        taskId: String,
        input: UpdateTaskSettingsRequest
    ): TaskItem = patchSparse(baseUrl, token, "/api/tasks/$taskId", input)

    suspend fun createSubTopic(
        baseUrl: String,
        token: String,
        parentTaskId: String,
        input: CreateSubTopicRequest
    ): TaskItem = postSparse(baseUrl, token, "/api/tasks/$parentTaskId/subtopics", input)

    suspend fun mergeSubTopicToParent(
        baseUrl: String,
        token: String,
        taskId: String,
        input: MergeSubTopicRequest = MergeSubTopicRequest()
    ) {
        post<MergeSubTopicRequest, Unit>(
            baseUrl = baseUrl,
            token = token,
            path = "/api/tasks/$taskId/merge-to-parent",
            body = input,
            ignoreBody = true
        )
    }

    suspend fun followUpDelegation(
        baseUrl: String,
        token: String,
        runId: String,
        prompt: String
    ): RunItem = post(
        baseUrl = baseUrl,
        token = token,
        path = "/api/runs/$runId/follow-up",
        body = FollowUpDelegationRequest(prompt = prompt)
    )

    suspend fun listRuns(baseUrl: String, token: String, taskId: String): List<RunItem> =
        get(baseUrl, token, "/api/tasks/$taskId/runs")

    suspend fun startRun(
        baseUrl: String,
        token: String,
        taskId: String,
        prompt: String,
        agentId: String? = null
    ): RunItem = post(
        baseUrl,
        token,
        "/api/tasks/$taskId/runs",
        StartRunRequest(prompt = prompt, agentId = agentId)
    )

    suspend fun cancelRun(baseUrl: String, token: String, runId: String) {
        postEmpty<Unit>(baseUrl, token, "/api/runs/$runId/cancel", ignoreBody = true)
    }

    suspend fun getTaskTree(baseUrl: String, token: String, taskId: String): List<EventNode> =
        get(baseUrl, token, "/api/tasks/$taskId/tree")

    suspend fun getTaskDiff(baseUrl: String, token: String, taskId: String): DiffResponse =
        get(baseUrl, token, "/api/tasks/$taskId/diff")

    suspend fun listApprovals(baseUrl: String, token: String): List<ApprovalRequest> =
        get(baseUrl, token, "/api/approvals")

    suspend fun resolveApproval(
        baseUrl: String,
        token: String,
        approvalId: String,
        decision: String,
        optionId: String? = null
    ) {
        postSparse<ResolveApprovalRequest, Unit>(
            baseUrl,
            token,
            "/api/approvals/$approvalId/resolve",
            ResolveApprovalRequest(decision = decision, optionId = optionId),
            ignoreBody = true
        )
    }

    suspend fun listQuestions(baseUrl: String, token: String): List<UserQuestionRequest> =
        get(baseUrl, token, "/api/questions")

    suspend fun answerQuestion(
        baseUrl: String,
        token: String,
        questionId: String,
        answers: Map<String, List<String>>,
        cancelled: Boolean = false
    ) {
        post<ResolveUserQuestionRequest, Unit>(
            baseUrl,
            token,
            "/api/questions/$questionId/answer",
            ResolveUserQuestionRequest(answers = answers, cancelled = cancelled),
            ignoreBody = true
        )
    }

    suspend fun getBrowserActivity(
        baseUrl: String,
        token: String,
        taskId: String? = null
    ): BrowserActivityState {
        val query = if (!taskId.isNullOrBlank()) "?taskId=$taskId" else ""
        return get(baseUrl, token, "/api/browser/activity$query")
    }

    suspend fun stopBrowserActivity(
        baseUrl: String,
        token: String,
        taskId: String? = null
    ): BrowserActivityState = postSparse(
        baseUrl = baseUrl,
        token = token,
        path = "/api/browser/activity/stop",
        body = BrowserStopRequest(taskId = taskId)
    )

    suspend fun listBrowserOriginApprovals(
        baseUrl: String,
        token: String,
        taskId: String? = null
    ): List<BrowserOriginApprovalRequest> {
        val query = if (!taskId.isNullOrBlank()) "?taskId=$taskId" else ""
        return get(baseUrl, token, "/api/browser/origin-approvals$query")
    }

    suspend fun decideBrowserOriginApproval(
        baseUrl: String,
        token: String,
        requestId: String,
        decision: String
    ) {
        post<BrowserOriginDecisionRequest, Unit>(
            baseUrl = baseUrl,
            token = token,
            path = "/api/browser/origin-approvals/$requestId/decide",
            body = BrowserOriginDecisionRequest(decision = decision),
            ignoreBody = true
        )
    }

    suspend fun getAgents(baseUrl: String, token: String): List<AgentDetection> =
        get(baseUrl, token, "/api/agents")

    suspend fun getInstalledPlugins(baseUrl: String, token: String): MobileInstalledPluginsResponse =
        get(baseUrl, token, "/api/plugins")

    suspend fun getPluginMarketplace(
        baseUrl: String,
        token: String,
        refresh: Boolean = false
    ): MobileMarketplaceRegistry =
        get(baseUrl, token, if (refresh) "/api/plugins/marketplace?refresh=1" else "/api/plugins/marketplace")

    suspend fun installMarketplacePlugin(
        baseUrl: String,
        token: String,
        pluginId: String
    ): MobileRuntimePlugin = post(
        baseUrl = baseUrl,
        token = token,
        path = "/api/plugins/install",
        body = MobileInstallPluginRequest(marketplaceId = pluginId, trustPermissions = true)
    )

    suspend fun updatePluginState(
        baseUrl: String,
        token: String,
        pluginId: String,
        input: MobileUpdatePluginStateRequest
    ): MobileRuntimePlugin = patchSparse(
        baseUrl = baseUrl,
        token = token,
        path = "/api/plugins/$pluginId",
        body = input
    )

    suspend fun uninstallPlugin(baseUrl: String, token: String, pluginId: String) {
        delete<Unit>(baseUrl, token, "/api/plugins/$pluginId", ignoreBody = true)
    }

    suspend fun syncTaskPlugin(
        baseUrl: String,
        token: String,
        pluginId: String
    ): MobileSyncPluginResponse = postEmpty(baseUrl, token, "/api/plugins/$pluginId/sync")

    suspend fun getBotState(baseUrl: String, token: String): BotStateSnapshot =
        get(baseUrl, token, "/api/bot/state")

    suspend fun chatWithBot(baseUrl: String, token: String, message: String): BotMessage =
        post(baseUrl, token, "/api/bot/chat", BotChatRequest(message = message))

    suspend fun cancelBotChat(baseUrl: String, token: String) {
        postEmpty<Unit>(baseUrl, token, "/api/bot/cancel", ignoreBody = true)
    }

    suspend fun correctVoiceText(
        baseUrl: String,
        token: String,
        text: String,
        taskId: String? = null
    ): VoiceCorrectResponse = post(
        baseUrl = baseUrl,
        token = token,
        path = "/api/voice/correct",
        body = VoiceCorrectRequest(text = text, taskId = taskId)
    )

    suspend fun transcribeVoiceAudio(
        baseUrl: String,
        token: String,
        audioBase64: String,
        mimeType: String = "audio/mp4",
        taskId: String? = null
    ): VoiceTranscribeResponse = post(
        baseUrl = baseUrl,
        token = token,
        path = "/api/voice/transcribe",
        body = VoiceTranscribeRequest(
            audioBase64 = audioBase64,
            mimeType = mimeType,
            taskId = taskId
        )
    )

    private suspend inline fun <reified T> get(
        baseUrl: String,
        token: String,
        path: String
    ): T = executeRequest(
        Request.Builder()
            .url("${baseUrl.trimEnd('/')}$path")
            .get()
            .applyAuth(token)
            .build()
    )

    private suspend inline fun <reified B, reified T> post(
        baseUrl: String,
        token: String,
        path: String,
        body: B,
        ignoreBody: Boolean = false
    ): T {
        val payload = json.encodeToString(body).toRequestBody(jsonMediaType)
        return executeRequest(
            Request.Builder()
                .url("${baseUrl.trimEnd('/')}$path")
                .post(payload)
                .applyAuth(token)
                .build(),
            ignoreBody = ignoreBody
        )
    }

    private suspend inline fun <reified B, reified T> postSparse(
        baseUrl: String,
        token: String,
        path: String,
        body: B,
        ignoreBody: Boolean = false
    ): T {
        val payload = sparseJson.encodeToString(body).toRequestBody(jsonMediaType)
        return executeRequest(
            Request.Builder()
                .url("${baseUrl.trimEnd('/')}$path")
                .post(payload)
                .applyAuth(token)
                .build(),
            ignoreBody = ignoreBody
        )
    }

    private suspend inline fun <reified T> delete(
        baseUrl: String,
        token: String,
        path: String,
        ignoreBody: Boolean = false
    ): T = executeRequest(
        Request.Builder()
            .url("${baseUrl.trimEnd('/')}$path")
            .delete()
            .applyAuth(token)
            .build(),
        ignoreBody = ignoreBody
    )

    private suspend inline fun <reified B, reified T> patch(
        baseUrl: String,
        token: String,
        path: String,
        body: B
    ): T {
        val payload = json.encodeToString(body).toRequestBody(jsonMediaType)
        return executeRequest(
            Request.Builder()
                .url("${baseUrl.trimEnd('/')}$path")
                .patch(payload)
                .applyAuth(token)
                .build()
        )
    }

    private suspend inline fun <reified B, reified T> patchSparse(
        baseUrl: String,
        token: String,
        path: String,
        body: B
    ): T {
        val payload = sparseJson.encodeToString(body).toRequestBody(jsonMediaType)
        return executeRequest(
            Request.Builder()
                .url("${baseUrl.trimEnd('/')}$path")
                .patch(payload)
                .applyAuth(token)
                .build()
        )
    }

    private suspend inline fun <reified T> postEmpty(
        baseUrl: String,
        token: String,
        path: String,
        ignoreBody: Boolean = false
    ): T {
        val empty = "{}".toRequestBody(jsonMediaType)
        return executeRequest(
            Request.Builder()
                .url("${baseUrl.trimEnd('/')}$path")
                .post(empty)
                .applyAuth(token)
                .build(),
            ignoreBody = ignoreBody
        )
    }

    private fun Request.Builder.applyAuth(token: String): Request.Builder {
        header("Accept", "application/json")
        if (token.isNotBlank()) {
            header("Authorization", "Bearer ${token.trim()}")
        }
        return this
    }

    @Suppress("UNCHECKED_CAST")
    private suspend inline fun <reified T> executeRequest(
        request: Request,
        ignoreBody: Boolean = false
    ): T = withContext(Dispatchers.IO) {
        okHttp.newCall(request).execute().use { response ->
            val raw = response.body?.string().orEmpty()
            if (!response.isSuccessful) {
                throw PhasorApiException(
                    statusCode = response.code,
                    message = raw.ifBlank { "HTTP ${response.code}" }
                )
            }
            if (ignoreBody && T::class == Unit::class) {
                Unit as T
            } else {
                json.decodeFromString<T>(raw)
            }
        }
    }
}
