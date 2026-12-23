package dev.phasor.mobile.ui

import android.app.Application
import android.os.Build
import androidx.lifecycle.AndroidViewModel
import androidx.lifecycle.viewModelScope
import dev.phasor.mobile.BuildConfig
import dev.phasor.mobile.data.ApkInstallOutcome
import dev.phasor.mobile.data.AppUpdateInfo
import dev.phasor.mobile.data.AppUpdateManager
import dev.phasor.mobile.data.HostVault
import dev.phasor.mobile.data.PairingUriParser
import dev.phasor.mobile.data.PhasorApiClient
import dev.phasor.mobile.data.PhasorApiException
import dev.phasor.mobile.data.PhasorWebSocketManager
import dev.phasor.mobile.data.VoiceAssistantController
import dev.phasor.mobile.data.VoiceUiState
import java.io.File
import dev.phasor.mobile.model.*
import dev.phasor.mobile.widgets.PhasorStatusWidgetProvider
import kotlinx.coroutines.Job
import kotlinx.coroutines.async
import kotlinx.coroutines.delay
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.flow.update
import kotlinx.coroutines.launch
import kotlinx.coroutines.sync.Mutex
import kotlinx.coroutines.sync.withLock
import kotlinx.serialization.json.decodeFromJsonElement
import java.time.Instant
import java.util.UUID

data class PhasorUiState(
    val hosts: List<DesktopHostProfile> = emptyList(),
    val activeHost: DesktopHostProfile? = null,
    val connectionState: ConnectionState = ConnectionState.DISCONNECTED,
    val biometricLockEnabled: Boolean = false,
    val unlocked: Boolean = true,
    val pairingBusy: Boolean = false,
    val errorBanner: String? = null,
    val hostHealth: HealthResponse? = null,
    val agents: List<AgentDetection> = emptyList(),
    val tasks: List<TaskItem> = emptyList(),
    val selectedTaskId: String? = null,
    val runsByTask: Map<String, List<RunItem>> = emptyMap(),
    val nodesByTask: Map<String, List<EventNode>> = emptyMap(),
    val diffByTask: Map<String, DiffResponse> = emptyMap(),
    val approvals: List<ApprovalRequest> = emptyList(),
    val questions: List<UserQuestionRequest> = emptyList(),
    val botState: BotStateSnapshot = BotStateSnapshot(),
    val loadingTasks: Boolean = false,
    val loadingTaskDetail: Boolean = false,
    val sendingPrompt: Boolean = false,
    val sendingBot: Boolean = false,
    val availableUpdate: AppUpdateInfo? = null,
    val updateBannerDismissed: Boolean = false,
    val checkingUpdate: Boolean = false,
    val downloadingUpdate: Boolean = false,
    val downloadProgress: Float = 0f,
    val downloadedApkPath: String? = null,
    val updateStatusMessage: String? = null,
    val autoSubmitVoice: Boolean = false,
    val voiceState: VoiceUiState = VoiceUiState(),
    val pendingOpenApprovalsSheet: Boolean = false,
    val requestedTab: Int? = null,
    val installedPlugins: List<MobileRuntimePlugin> = emptyList(),
    val marketplacePlugins: List<MobileMarketplaceEntry> = emptyList(),
    val loadingPlugins: Boolean = false,
    val pluginBusyId: String? = null,
    val pluginStatusMessage: String? = null,
    val browserActivity: BrowserActivityState? = null,
    val browserOriginApprovals: List<BrowserOriginApprovalRequest> = emptyList(),
    val browserBusy: Boolean = false
)

class PhasorViewModel(application: Application) : AndroidViewModel(application) {
    private val vault = HostVault(application)
    private val api = PhasorApiClient()
    private val ws = PhasorWebSocketManager(api, viewModelScope)
    private val updater = AppUpdateManager(api.httpClient())
    private val voice = VoiceAssistantController(application)

    private val _uiState = MutableStateFlow(PhasorUiState())
    val uiState: StateFlow<PhasorUiState> = _uiState.asStateFlow()

    private data class BufferedNodeDelta(
        val taskId: String,
        val runId: String,
        val nodeId: String,
        val channel: String?,
        var deltaText: String
    )

    private val deltaMutex = Mutex()
    private val pendingNodeDeltas = LinkedHashMap<String, BufferedNodeDelta>()
    private var deltaFlushJob: Job? = null

    init {
        val savedHosts = vault.listHosts()
        val activeId = vault.getActiveHostId()
        val active = savedHosts.firstOrNull { it.id == activeId } ?: savedHosts.firstOrNull()
        val lockEnabled = vault.isBiometricLockEnabled()
        val autoVoice = vault.isAutoSubmitVoiceEnabled()

        _uiState.update {
            it.copy(
                hosts = savedHosts,
                activeHost = active,
                biometricLockEnabled = lockEnabled,
                unlocked = !lockEnabled || active == null,
                autoSubmitVoice = autoVoice
            )
        }

        viewModelScope.launch {
            voice.state.collect { vs ->
                _uiState.update { it.copy(voiceState = vs) }
            }
        }

        observeWebSocket()
        if (active != null && (!lockEnabled)) {
            connectHost(active)
        }
        checkForUpdates(manual = false)
    }

    fun checkForUpdates(manual: Boolean = true) {
        if (_uiState.value.checkingUpdate || _uiState.value.downloadingUpdate) return
        viewModelScope.launch {
            _uiState.update {
                it.copy(
                    checkingUpdate = true,
                    updateStatusMessage = if (manual) "正在检查最新版本..." else it.updateStatusMessage
                )
            }
            runCatching {
                updater.checkLatestRelease(BuildConfig.VERSION_NAME)
            }.onSuccess { info ->
                _uiState.update { cur ->
                    cur.copy(
                        checkingUpdate = false,
                        availableUpdate = info,
                        updateBannerDismissed = if (info != null && manual) false else cur.updateBannerDismissed,
                        updateStatusMessage = when {
                            info != null -> "发现新版本 v${info.version}"
                            manual -> "当前已是最新版本 (v${BuildConfig.VERSION_NAME})"
                            else -> cur.updateStatusMessage
                        }
                    )
                }
            }.onFailure { err ->
                _uiState.update { cur ->
                    cur.copy(
                        checkingUpdate = false,
                        updateStatusMessage = if (manual) (err.message ?: "检查更新失败，请稍后重试") else cur.updateStatusMessage
                    )
                }
            }
        }
    }

    fun dismissUpdateBanner() {
        _uiState.update { it.copy(updateBannerDismissed = true) }
    }

    fun downloadAndInstallUpdate() {
        val info = _uiState.value.availableUpdate ?: return
        if (_uiState.value.downloadingUpdate) return
        val appContext = getApplication<Application>()

        // If already downloaded earlier (e.g. returning from Unknown Sources permission settings), install directly.
        val existingPath = _uiState.value.downloadedApkPath
        if (!existingPath.isNullOrBlank()) {
            val file = File(existingPath)
            if (file.isFile && file.length() > 0L && file.name.contains(info.version)) {
                val outcome = updater.installApk(appContext, file)
                _uiState.update {
                    it.copy(
                        updateStatusMessage = when (outcome) {
                            ApkInstallOutcome.LAUNCHED -> "已拉起系统安装界面，请确认覆盖更新"
                            ApkInstallOutcome.NEEDS_UNKNOWN_SOURCES_PERMISSION -> "请允许安装未知来源应用，返回后再点一次即可安装"
                        }
                    )
                }
                return
            }
        }

        if (info.apkDownloadUrl.isNullOrBlank()) {
            runCatching {
                val intent = android.content.Intent(
                    android.content.Intent.ACTION_VIEW,
                    android.net.Uri.parse(info.releaseUrl)
                ).addFlags(android.content.Intent.FLAG_ACTIVITY_NEW_TASK)
                appContext.startActivity(intent)
            }
            return
        }

        viewModelScope.launch {
            _uiState.update {
                it.copy(
                    downloadingUpdate = true,
                    downloadProgress = 0f,
                    updateStatusMessage = "正在下载 v${info.version} 安装包..."
                )
            }
            runCatching {
                updater.downloadApk(appContext, info) { progress ->
                    _uiState.update { it.copy(downloadProgress = progress) }
                }
            }.onSuccess { apkFile ->
                val outcome = updater.installApk(appContext, apkFile)
                _uiState.update {
                    it.copy(
                        downloadingUpdate = false,
                        downloadProgress = 1f,
                        downloadedApkPath = apkFile.absolutePath,
                        updateStatusMessage = when (outcome) {
                            ApkInstallOutcome.LAUNCHED -> "下载完成，已拉起系统安装器"
                            ApkInstallOutcome.NEEDS_UNKNOWN_SOURCES_PERMISSION -> "下载完成，请允许安装未知来源应用后再次点击安装"
                        }
                    )
                }
            }.onFailure { err ->
                _uiState.update {
                    it.copy(
                        downloadingUpdate = false,
                        downloadProgress = 0f,
                        updateStatusMessage = err.message ?: "下载安装包失败，可前往 GitHub Release 下载"
                    )
                }
            }
        }
    }

    private fun observeWebSocket() {
        viewModelScope.launch {
            var wasConnected = false
            ws.connectionState.collect { state ->
                _uiState.update { it.copy(connectionState = state) }
                if (state == ConnectionState.CONNECTED && wasConnected) {
                    refreshWorkspace()
                }
                if (state == ConnectionState.CONNECTED) {
                    wasConnected = true
                }
            }
        }
        viewModelScope.launch {
            ws.events.collect { envelope ->
                applyWsEnvelope(envelope)
            }
        }
        viewModelScope.launch {
            ws.authExpired.collect {
                _uiState.update {
                    it.copy(
                        connectionState = ConnectionState.DISCONNECTED,
                        errorBanner = "设备访问令牌已失效或被撤销，请重新扫码配对。"
                    )
                }
            }
        }
    }

    fun markUnlocked() {
        _uiState.update { it.copy(unlocked = true) }
        _uiState.value.activeHost?.let { connectHost(it) }
    }

    fun setBiometricLock(enabled: Boolean) {
        vault.setBiometricLockEnabled(enabled)
        _uiState.update { it.copy(biometricLockEnabled = enabled) }
    }

    fun setAutoSubmitVoice(enabled: Boolean) {
        vault.setAutoSubmitVoiceEnabled(enabled)
        _uiState.update { it.copy(autoSubmitVoice = enabled) }
    }

    fun toggleVoiceInput(taskId: String?, onTranscriptReady: (String) -> Unit) {
        if (_uiState.value.voiceState.listening) {
            voice.stopListening()
            return
        }
        voice.startListening(
            onFinalText = { raw ->
                val clean = raw.trim()
                if (clean.isBlank()) return@startListening
                val host = _uiState.value.activeHost
                if (host == null) {
                    onTranscriptReady(clean)
                    return@startListening
                }
                viewModelScope.launch {
                    voice.setTranscribing(true)
                    val corrected = runCatching {
                        api.correctVoiceText(host.baseUrl, host.accessToken, clean, taskId)
                    }.getOrNull()
                    voice.setTranscribing(false)
                    val finalText = corrected?.text?.takeIf { it.isNotBlank() } ?: clean
                    if (!corrected?.appliedHotwords.isNullOrEmpty()) {
                        voice.showToast("已纠偏术语：${corrected!!.appliedHotwords.joinToString("、")}")
                    }
                    onTranscriptReady(finalText)
                }
            },
            onAudioFallback = { audioBase64, mimeType ->
                val host = _uiState.value.activeHost
                if (host == null) {
                    voice.showError("未连接桌面主机，无法执行云端/桌面语音转写")
                    return@startListening
                }
                viewModelScope.launch {
                    voice.setTranscribing(true)
                    runCatching {
                        api.transcribeVoiceAudio(host.baseUrl, host.accessToken, audioBase64, mimeType, taskId)
                    }.onSuccess { res ->
                        voice.setTranscribing(false)
                        val text = res.text.trim()
                        if (text.isNotBlank()) {
                            if (res.appliedHotwords.isNotEmpty()) {
                                voice.showToast("已纠偏术语：${res.appliedHotwords.joinToString("、")}")
                            }
                            onTranscriptReady(text)
                        } else {
                            voice.showError("未识别到有效语音内容")
                        }
                    }.onFailure { err ->
                        voice.showError(err.message ?: "桌面端转写失败，请在桌面设置中检查语音引擎")
                    }
                }
            }
        )
    }

    fun stopVoiceListening() {
        voice.stopListening()
    }

    fun toggleSpeakMessage(messageId: String, text: String) {
        voice.toggleSpeak(messageId, text)
    }

    fun onAppForeground() {
        if (_uiState.value.unlocked && _uiState.value.activeHost != null) {
            ws.reconnectNow()
        }
    }

    fun onAppBackground() {
        if (_uiState.value.biometricLockEnabled && _uiState.value.activeHost != null) {
            _uiState.update { it.copy(unlocked = false) }
        }
    }

    fun consumePendingNavigation() {
        _uiState.update {
            it.copy(
                pendingOpenApprovalsSheet = false,
                requestedTab = null
            )
        }
    }

    fun clearError() {
        _uiState.update { it.copy(errorBanner = null) }
    }

    fun handleIncomingDeepLink(rawUri: String) {
        val parsed = PairingUriParser.parse(rawUri)
        if (parsed != null && (!parsed.pairingCode.isNullOrBlank() || !parsed.accessToken.isNullOrBlank())) {
            pairAndConnect(
                rawUrl = parsed.baseUrl,
                pairingCode = parsed.pairingCode.orEmpty(),
                manualToken = parsed.accessToken.orEmpty()
            )
            return
        }
        when {
            rawUri.startsWith("phasor://task/", ignoreCase = true) -> {
                val taskId = rawUri.removePrefix("phasor://task/").substringBefore('?')
                if (taskId.isNotBlank()) selectTask(taskId)
            }

            rawUri.startsWith("phasor://approval", ignoreCase = true) -> {
                _uiState.update {
                    it.copy(
                        selectedTaskId = null,
                        requestedTab = 0,
                        pendingOpenApprovalsSheet = true
                    )
                }
            }

            rawUri.startsWith("phasor://bot", ignoreCase = true) -> {
                _uiState.update {
                    it.copy(
                        selectedTaskId = null,
                        requestedTab = 1
                    )
                }
            }
        }
    }

    fun pairFromScannedText(rawQr: String) {
        val parsed = PairingUriParser.parse(rawQr)
        if (parsed == null) {
            _uiState.update { it.copy(errorBanner = "无法识别该二维码，请扫描桌面端 Phasor 配对二维码。") }
            return
        }
        pairAndConnect(
            rawUrl = parsed.baseUrl,
            pairingCode = parsed.pairingCode.orEmpty(),
            manualToken = parsed.accessToken.orEmpty()
        )
    }

    fun pairAndConnect(
        rawUrl: String,
        pairingCode: String,
        manualToken: String,
        customName: String = ""
    ) {
        val baseUrl = PairingUriParser.normalizeBaseUrl(rawUrl)
        if (baseUrl.isBlank()) {
            _uiState.update { it.copy(errorBanner = "请输入桌面端地址（如 https://xxx.trycloudflare.com 或 http://192.168.x.x:4318）") }
            return
        }

        viewModelScope.launch {
            _uiState.update { it.copy(pairingBusy = true, errorBanner = null) }
            try {
                val health = runCatching { api.getHealth(baseUrl) }.getOrNull()
                val deviceLabel = "${Build.MANUFACTURER} ${Build.MODEL} (Android)".trim()
                val token: String
                var sessionId: String? = null

                if (pairingCode.isNotBlank()) {
                    val res = api.exchangePairingCode(
                        baseUrl = baseUrl,
                        code = PairingUriParser.normalizeCode(pairingCode),
                        deviceName = deviceLabel
                    )
                    token = res.accessToken
                    sessionId = res.sessionId
                } else {
                    token = manualToken.trim()
                    val status = api.getAuthStatus(baseUrl, token)
                    if (!status.authenticated) {
                        throw PhasorApiException(401, "访问令牌无效或已过期，请使用 6 位配对码重新连接。")
                    }
                    sessionId = status.sessionId
                }

                val displayName = customName.trim().ifBlank {
                    health?.hostname?.takeIf { it.isNotBlank() }
                        ?: baseUrl.removePrefix("https://").removePrefix("http://")
                }
                val profile = DesktopHostProfile(
                    id = "host_${UUID.randomUUID().toString().take(8)}",
                    name = displayName,
                    baseUrl = baseUrl,
                    accessToken = token,
                    sessionId = sessionId,
                    platform = health?.platform,
                    lastConnectedAt = Instant.now().toString()
                )
                val updatedHosts = vault.upsertHost(profile)
                _uiState.update {
                    it.copy(
                        hosts = updatedHosts,
                        activeHost = profile,
                        hostHealth = health,
                        pairingBusy = false,
                        unlocked = true
                    )
                }
                connectHost(profile)
            } catch (err: Exception) {
                _uiState.update {
                    it.copy(
                        pairingBusy = false,
                        errorBanner = err.message ?: "连接桌面端失败，请检查网络与配对码。"
                    )
                }
            }
        }
    }

    fun selectHost(host: DesktopHostProfile) {
        vault.setActiveHostId(host.id)
        _uiState.update {
            it.copy(
                activeHost = host,
                selectedTaskId = null,
                tasks = emptyList(),
                runsByTask = emptyMap(),
                nodesByTask = emptyMap(),
                diffByTask = emptyMap(),
                approvals = emptyList(),
                questions = emptyList(),
                browserActivity = null,
                browserOriginApprovals = emptyList(),
                errorBanner = null
            )
        }
        connectHost(host)
    }

    fun removeHost(hostId: String) {
        val next = vault.removeHost(hostId)
        val wasActive = _uiState.value.activeHost?.id == hostId
        val nextActive = if (wasActive) next.firstOrNull() else _uiState.value.activeHost
        _uiState.update {
            it.copy(
                hosts = next,
                activeHost = nextActive,
                selectedTaskId = if (wasActive) null else it.selectedTaskId
            )
        }
        if (wasActive) {
            if (nextActive != null) connectHost(nextActive) else ws.disconnect()
        }
    }

    private fun connectHost(host: DesktopHostProfile) {
        ws.connect(host)
        refreshWorkspace()
    }

    fun refreshWorkspace() {
        val host = _uiState.value.activeHost ?: return
        viewModelScope.launch {
            _uiState.update { it.copy(loadingTasks = true) }
            try {
                val healthJob = async { runCatching { api.getHealth(host.baseUrl) }.getOrNull() }
                val tasksJob = async { api.listTasks(host.baseUrl, host.accessToken) }
                val approvalsJob = async { runCatching { api.listApprovals(host.baseUrl, host.accessToken) }.getOrDefault(emptyList()) }
                val questionsJob = async { runCatching { api.listQuestions(host.baseUrl, host.accessToken) }.getOrDefault(emptyList()) }
                val agentsJob = async { runCatching { api.getAgents(host.baseUrl, host.accessToken) }.getOrDefault(emptyList()) }
                val botJob = async { runCatching { api.getBotState(host.baseUrl, host.accessToken) }.getOrDefault(BotStateSnapshot()) }
                val pluginsJob = async { runCatching { api.getInstalledPlugins(host.baseUrl, host.accessToken).plugins }.getOrNull() }
                val browserActivityJob = async { runCatching { api.getBrowserActivity(host.baseUrl, host.accessToken) }.getOrNull() }
                val browserOriginsJob = async { runCatching { api.listBrowserOriginApprovals(host.baseUrl, host.accessToken) }.getOrDefault(emptyList()) }

                val tasks = tasksJob.await().filterNot { it.archived }
                val approvals = approvalsJob.await().filter { it.status == "pending" }
                val questions = questionsJob.await().filter { it.status == "pending" }
                val loadedPlugins = pluginsJob.await()
                val loadedBrowserActivity = browserActivityJob.await()
                val loadedBrowserOrigins = browserOriginsJob.await()

                _uiState.update { cur ->
                    cur.copy(
                        loadingTasks = false,
                        hostHealth = healthJob.await() ?: cur.hostHealth,
                        tasks = tasks,
                        approvals = approvals,
                        questions = questions,
                        agents = agentsJob.await(),
                        botState = botJob.await(),
                        installedPlugins = loadedPlugins ?: cur.installedPlugins,
                        browserActivity = loadedBrowserActivity ?: cur.browserActivity,
                        browserOriginApprovals = loadedBrowserOrigins,
                        errorBanner = null
                    )
                }
                syncHomeWidget(tasks, approvals)
                _uiState.value.selectedTaskId?.let { loadTaskDetails(it) }
            } catch (err: Exception) {
                val msg = if (err is PhasorApiException && err.statusCode == 401) {
                    "设备会话已失效或被撤销，请重新扫码配对。"
                } else {
                    err.message ?: "刷新工作台失败"
                }
                _uiState.update { it.copy(loadingTasks = false, errorBanner = msg) }
            }
        }
    }

    fun selectTask(taskId: String?) {
        _uiState.update { it.copy(selectedTaskId = taskId) }
        if (taskId != null) {
            loadTaskDetails(taskId)
        }
    }

    fun loadTaskDetails(taskId: String) {
        val host = _uiState.value.activeHost ?: return
        viewModelScope.launch {
            _uiState.update { it.copy(loadingTaskDetail = true) }
            try {
                val runsJob = async { runCatching { api.listRuns(host.baseUrl, host.accessToken, taskId) }.getOrDefault(emptyList()) }
                val nodesJob = async { runCatching { api.getTaskTree(host.baseUrl, host.accessToken, taskId) }.getOrDefault(emptyList()) }
                val diffJob = async { runCatching { api.getTaskDiff(host.baseUrl, host.accessToken, taskId) }.getOrNull() }

                val runs = runsJob.await()
                val nodes = nodesJob.await()
                val diff = diffJob.await()

                _uiState.update { cur ->
                    cur.copy(
                        loadingTaskDetail = false,
                        runsByTask = cur.runsByTask + (taskId to runs),
                        nodesByTask = cur.nodesByTask + (taskId to nodes),
                        diffByTask = if (diff != null) cur.diffByTask + (taskId to diff) else cur.diffByTask
                    )
                }
            } catch (_: Exception) {
                _uiState.update { it.copy(loadingTaskDetail = false) }
            }
        }
    }

    fun createTask(
        title: String,
        repoPath: String,
        agentId: String,
        initialPrompt: String,
        description: String = "",
        useWorktree: Boolean = true
    ) {
        val host = _uiState.value.activeHost ?: return
        viewModelScope.launch {
            try {
                val created = api.createTask(
                    host.baseUrl,
                    host.accessToken,
                    CreateTaskRequest(
                        title = title.trim(),
                        description = description.trim(),
                        repoPath = repoPath.trim(),
                        useWorktree = useWorktree,
                        activeAgentId = agentId
                    )
                )
                _uiState.update { cur ->
                    cur.copy(
                        tasks = listOf(created) + cur.tasks.filterNot { it.id == created.id },
                        selectedTaskId = created.id
                    )
                }
                if (initialPrompt.isNotBlank()) {
                    sendTaskPrompt(created.id, initialPrompt.trim())
                } else {
                    loadTaskDetails(created.id)
                }
            } catch (err: Exception) {
                _uiState.update { it.copy(errorBanner = err.message ?: "创建任务失败") }
            }
        }
    }

    fun updateTaskSettings(
        taskId: String,
        activeAgentId: String? = null,
        activeModel: String? = null,
        executionMode: String? = null,
        reasoningEffort: String? = null
    ) {
        val host = _uiState.value.activeHost ?: return
        viewModelScope.launch {
            runCatching {
                api.updateTaskSettings(
                    host.baseUrl,
                    host.accessToken,
                    taskId,
                    UpdateTaskSettingsRequest(
                        activeAgentId = activeAgentId,
                        activeModel = activeModel,
                        executionMode = executionMode,
                        reasoningEffort = reasoningEffort
                    )
                )
            }.onSuccess { updated ->
                _uiState.update { cur ->
                    cur.copy(tasks = cur.tasks.map { if (it.id == updated.id) updated else it })
                }
            }.onFailure { err ->
                _uiState.update { it.copy(errorBanner = err.message ?: "更新会话配置失败") }
            }
        }
    }

    fun createSubTopic(
        parentTaskId: String,
        title: String,
        agentId: String,
        worktreeMode: String = "shared_parent",
        initialPrompt: String = ""
    ) {
        val host = _uiState.value.activeHost ?: return
        viewModelScope.launch {
            runCatching {
                api.createSubTopic(
                    host.baseUrl,
                    host.accessToken,
                    parentTaskId,
                    CreateSubTopicRequest(
                        title = title.trim().ifBlank { null },
                        subTopicKind = "worker",
                        worktreeMode = worktreeMode,
                        activeAgentId = agentId.ifBlank { null },
                        initialPrompt = initialPrompt.trim().ifBlank { null }
                    )
                )
            }.onSuccess { sub ->
                _uiState.update { cur ->
                    cur.copy(
                        tasks = listOf(sub) + cur.tasks.filterNot { it.id == sub.id },
                        selectedTaskId = sub.id
                    )
                }
                loadTaskDetails(sub.id)
            }.onFailure { err ->
                _uiState.update { it.copy(errorBanner = err.message ?: "创建协作子主题失败") }
            }
        }
    }

    fun mergeSubTopicToParent(taskId: String, autoContinueParent: Boolean = true) {
        val host = _uiState.value.activeHost ?: return
        val parentId = _uiState.value.tasks.firstOrNull { it.id == taskId }?.parentTaskId
        viewModelScope.launch {
            runCatching {
                api.mergeSubTopicToParent(
                    host.baseUrl,
                    host.accessToken,
                    taskId,
                    MergeSubTopicRequest(autoContinueParent = autoContinueParent)
                )
            }.onSuccess {
                refreshWorkspace()
                if (!parentId.isNullOrBlank()) {
                    selectTask(parentId)
                }
            }.onFailure { err ->
                _uiState.update { it.copy(errorBanner = err.message ?: "合并子主题失败") }
            }
        }
    }

    fun followUpDelegation(taskId: String, runId: String, prompt: String) {
        val host = _uiState.value.activeHost ?: return
        val text = prompt.trim()
        if (text.isBlank()) return
        viewModelScope.launch {
            _uiState.update { it.copy(sendingPrompt = true, errorBanner = null) }
            runCatching {
                api.followUpDelegation(host.baseUrl, host.accessToken, runId, text)
            }.onSuccess { run ->
                _uiState.update { cur ->
                    val list = cur.runsByTask[taskId].orEmpty()
                    val next = list.filterNot { it.id == run.id } + run
                    cur.copy(sendingPrompt = false, runsByTask = cur.runsByTask + (taskId to next))
                }
                loadTaskDetails(taskId)
            }.onFailure { err ->
                _uiState.update {
                    it.copy(sendingPrompt = false, errorBanner = err.message ?: "向委派专家追问失败")
                }
            }
        }
    }

    fun updateTaskStatus(taskId: String, status: String) {
        val host = _uiState.value.activeHost ?: return
        viewModelScope.launch {
            runCatching { api.updateTaskStatus(host.baseUrl, host.accessToken, taskId, status) }
                .onSuccess { updated ->
                    _uiState.update { cur ->
                        cur.copy(tasks = cur.tasks.map { if (it.id == updated.id) updated else it })
                    }
                }
        }
    }

    fun sendTaskPrompt(taskId: String, prompt: String) {
        val host = _uiState.value.activeHost ?: return
        if (prompt.isBlank()) return
        viewModelScope.launch {
            _uiState.update { it.copy(sendingPrompt = true, errorBanner = null) }
            try {
                val run = api.startRun(host.baseUrl, host.accessToken, taskId, prompt.trim())
                _uiState.update { cur ->
                    val list = cur.runsByTask[taskId].orEmpty()
                    val next = list.filterNot { it.id == run.id } + run
                    cur.copy(sendingPrompt = false, runsByTask = cur.runsByTask + (taskId to next))
                }
            } catch (err: Exception) {
                _uiState.update {
                    it.copy(sendingPrompt = false, errorBanner = err.message ?: "发送指令失败")
                }
            }
        }
    }

    fun cancelActiveRun(taskId: String) {
        val host = _uiState.value.activeHost ?: return
        val activeRun = _uiState.value.runsByTask[taskId]
            ?.lastOrNull { it.status == "running" || it.status == "queued" }
            ?: return
        viewModelScope.launch {
            runCatching { api.cancelRun(host.baseUrl, host.accessToken, activeRun.id) }
        }
    }

    fun resolveApproval(approvalId: String, decision: String, optionId: String? = null) {
        val host = _uiState.value.activeHost ?: return
        viewModelScope.launch {
            runCatching { api.resolveApproval(host.baseUrl, host.accessToken, approvalId, decision, optionId) }
                .onSuccess {
                    _uiState.update { cur ->
                        cur.copy(approvals = cur.approvals.filterNot { it.id == approvalId })
                    }
                }
                .onFailure { err ->
                    _uiState.update { it.copy(errorBanner = err.message ?: "审批提交失败") }
                }
        }
    }

    fun refreshPlugins(forceMarketplace: Boolean = false) {
        val host = _uiState.value.activeHost ?: return
        viewModelScope.launch {
            _uiState.update { it.copy(loadingPlugins = true, pluginStatusMessage = null) }
            val installedJob = async { runCatching { api.getInstalledPlugins(host.baseUrl, host.accessToken).plugins } }
            val storeJob = async { runCatching { api.getPluginMarketplace(host.baseUrl, host.accessToken, forceMarketplace).plugins } }

            val installed = installedJob.await()
            val store = storeJob.await()
            _uiState.update { cur ->
                cur.copy(
                    loadingPlugins = false,
                    installedPlugins = installed.getOrNull() ?: cur.installedPlugins,
                    marketplacePlugins = store.getOrNull() ?: cur.marketplacePlugins,
                    pluginStatusMessage = installed.exceptionOrNull()?.message ?: store.exceptionOrNull()?.message
                )
            }
        }
    }

    fun installMarketplacePlugin(pluginId: String) {
        val host = _uiState.value.activeHost ?: return
        viewModelScope.launch {
            _uiState.update { it.copy(pluginBusyId = pluginId, pluginStatusMessage = null) }
            runCatching {
                api.installMarketplacePlugin(host.baseUrl, host.accessToken, pluginId)
            }.onSuccess { installed ->
                _uiState.update { cur ->
                    cur.copy(
                        pluginBusyId = null,
                        installedPlugins = listOf(installed) + cur.installedPlugins.filterNot { it.id == installed.id },
                        pluginStatusMessage = "已成功安装 ${installed.manifest.name.pick().ifBlank { installed.id }}"
                    )
                }
            }.onFailure { err ->
                _uiState.update {
                    it.copy(pluginBusyId = null, pluginStatusMessage = err.message ?: "插件安装失败")
                }
            }
        }
    }

    fun togglePluginEnabled(pluginId: String, enabled: Boolean) {
        val host = _uiState.value.activeHost ?: return
        viewModelScope.launch {
            _uiState.update { it.copy(pluginBusyId = pluginId) }
            runCatching {
                api.updatePluginState(
                    host.baseUrl,
                    host.accessToken,
                    pluginId,
                    MobileUpdatePluginStateRequest(enabled = enabled)
                )
            }.onSuccess { updated ->
                _uiState.update { cur ->
                    cur.copy(
                        pluginBusyId = null,
                        installedPlugins = cur.installedPlugins.map { if (it.id == updated.id) updated else it }
                    )
                }
            }.onFailure { err ->
                _uiState.update {
                    it.copy(pluginBusyId = null, pluginStatusMessage = err.message ?: "切换插件状态失败")
                }
            }
        }
    }

    fun trustPlugin(pluginId: String) {
        val host = _uiState.value.activeHost ?: return
        viewModelScope.launch {
            _uiState.update { it.copy(pluginBusyId = pluginId) }
            runCatching {
                api.updatePluginState(
                    host.baseUrl,
                    host.accessToken,
                    pluginId,
                    MobileUpdatePluginStateRequest(trusted = true, enabled = true)
                )
            }.onSuccess { updated ->
                _uiState.update { cur ->
                    cur.copy(
                        pluginBusyId = null,
                        installedPlugins = cur.installedPlugins.map { if (it.id == updated.id) updated else it },
                        pluginStatusMessage = "已信任并启用工作区插件"
                    )
                }
            }.onFailure { err ->
                _uiState.update {
                    it.copy(pluginBusyId = null, pluginStatusMessage = err.message ?: "信任插件失败")
                }
            }
        }
    }

    fun savePluginConfig(pluginId: String, config: Map<String, String>) {
        val host = _uiState.value.activeHost ?: return
        viewModelScope.launch {
            _uiState.update { it.copy(pluginBusyId = pluginId) }
            runCatching {
                api.updatePluginState(
                    host.baseUrl,
                    host.accessToken,
                    pluginId,
                    MobileUpdatePluginStateRequest(config = config)
                )
            }.onSuccess { updated ->
                _uiState.update { cur ->
                    cur.copy(
                        pluginBusyId = null,
                        installedPlugins = cur.installedPlugins.map { if (it.id == updated.id) updated else it },
                        pluginStatusMessage = "配置已加密保存至桌面端"
                    )
                }
            }.onFailure { err ->
                _uiState.update {
                    it.copy(pluginBusyId = null, pluginStatusMessage = err.message ?: "保存配置失败")
                }
            }
        }
    }

    fun syncTaskPlugin(pluginId: String) {
        val host = _uiState.value.activeHost ?: return
        viewModelScope.launch {
            _uiState.update { it.copy(pluginBusyId = pluginId, pluginStatusMessage = null) }
            runCatching {
                api.syncTaskPlugin(host.baseUrl, host.accessToken, pluginId)
            }.onSuccess { res ->
                _uiState.update {
                    it.copy(
                        pluginBusyId = null,
                        pluginStatusMessage = res.detail.ifBlank { "已同步 ${res.importedCount} 条任务" }
                    )
                }
                refreshWorkspace()
            }.onFailure { err ->
                _uiState.update {
                    it.copy(pluginBusyId = null, pluginStatusMessage = err.message ?: "同步插件任务失败")
                }
            }
        }
    }

    fun uninstallPlugin(pluginId: String) {
        val host = _uiState.value.activeHost ?: return
        viewModelScope.launch {
            _uiState.update { it.copy(pluginBusyId = pluginId) }
            runCatching {
                api.uninstallPlugin(host.baseUrl, host.accessToken, pluginId)
            }.onSuccess {
                _uiState.update { cur ->
                    cur.copy(
                        pluginBusyId = null,
                        installedPlugins = cur.installedPlugins.filterNot { it.id == pluginId },
                        pluginStatusMessage = "已卸载插件 $pluginId"
                    )
                }
            }.onFailure { err ->
                _uiState.update {
                    it.copy(pluginBusyId = null, pluginStatusMessage = err.message ?: "卸载插件失败")
                }
            }
        }
    }

    private fun enqueueNodeDelta(delta: NodeDeltaPayload) {
        viewModelScope.launch {
            deltaMutex.withLock {
                val key = "${delta.taskId}::${delta.nodeId}"
                val existing = pendingNodeDeltas[key]
                if (existing != null) {
                    existing.deltaText += delta.delta
                } else {
                    pendingNodeDeltas[key] = BufferedNodeDelta(
                        taskId = delta.taskId,
                        runId = delta.runId,
                        nodeId = delta.nodeId,
                        channel = delta.channel,
                        deltaText = delta.delta
                    )
                }
                if (deltaFlushJob?.isActive != true) {
                    deltaFlushJob = viewModelScope.launch {
                        delay(40L)
                        flushPendingNodeDeltas()
                    }
                }
            }
        }
    }

    private suspend fun flushPendingNodeDeltas() {
        val snapshot = deltaMutex.withLock {
            if (pendingNodeDeltas.isEmpty()) return
            val copy = pendingNodeDeltas.values.toList()
            pendingNodeDeltas.clear()
            copy
        }
        val byTask = snapshot.groupBy { it.taskId }
        _uiState.update { cur ->
            val updatedMap = cur.nodesByTask.toMutableMap()
            for ((taskId, deltas) in byTask) {
                val list = updatedMap[taskId].orEmpty().toMutableList()
                for (d in deltas) {
                    val idx = list.indexOfFirst { it.id == d.nodeId }
                    if (idx >= 0) {
                        val prev = list[idx]
                        list[idx] = prev.copy(content = prev.content + d.deltaText)
                    } else {
                        list.add(
                            EventNode(
                                id = d.nodeId,
                                taskId = d.taskId,
                                runId = d.runId,
                                type = if (d.channel == "thought") "thought" else "message",
                                content = d.deltaText
                            )
                        )
                    }
                }
                updatedMap[taskId] = list
            }
            cur.copy(nodesByTask = updatedMap)
        }
    }

    fun answerQuestion(questionId: String, answers: Map<String, List<String>>, cancelled: Boolean = false) {
        val host = _uiState.value.activeHost ?: return
        viewModelScope.launch {
            runCatching {
                api.answerQuestion(host.baseUrl, host.accessToken, questionId, answers, cancelled)
            }.onSuccess {
                _uiState.update { cur ->
                    cur.copy(questions = cur.questions.filterNot { it.id == questionId })
                }
            }.onFailure { err ->
                _uiState.update { it.copy(errorBanner = err.message ?: "提交回答失败") }
            }
        }
    }

    fun sendBotMessage(text: String) {
        val host = _uiState.value.activeHost ?: return
        if (text.isBlank()) return
        viewModelScope.launch {
            _uiState.update { it.copy(sendingBot = true) }
            try {
                api.chatWithBot(host.baseUrl, host.accessToken, text.trim())
                _uiState.update { it.copy(sendingBot = false) }
            } catch (err: Exception) {
                _uiState.update {
                    it.copy(sendingBot = false, errorBanner = err.message ?: "发送 Bot 消息失败")
                }
            }
        }
    }

    fun cancelBot() {
        val host = _uiState.value.activeHost ?: return
        viewModelScope.launch {
            runCatching { api.cancelBotChat(host.baseUrl, host.accessToken) }
        }
    }

    fun stopBrowserActivity(taskId: String? = null) {
        val host = _uiState.value.activeHost ?: return
        viewModelScope.launch {
            _uiState.update { it.copy(browserBusy = true) }
            runCatching {
                api.stopBrowserActivity(host.baseUrl, host.accessToken, taskId)
            }.onSuccess { updated ->
                _uiState.update { cur ->
                    cur.copy(browserBusy = false, browserActivity = updated)
                }
            }.onFailure { err ->
                _uiState.update {
                    it.copy(browserBusy = false, errorBanner = err.message ?: "停止浏览器代理失败")
                }
            }
        }
    }

    fun decideBrowserOriginApproval(requestId: String, decision: String) {
        val host = _uiState.value.activeHost ?: return
        viewModelScope.launch {
            _uiState.update { it.copy(browserBusy = true) }
            runCatching {
                api.decideBrowserOriginApproval(host.baseUrl, host.accessToken, requestId, decision)
            }.onSuccess {
                _uiState.update { cur ->
                    cur.copy(
                        browserBusy = false,
                        browserOriginApprovals = cur.browserOriginApprovals.filterNot { it.requestId == requestId }
                    )
                }
            }.onFailure { err ->
                _uiState.update {
                    it.copy(browserBusy = false, errorBanner = err.message ?: "提交站点放行审批失败")
                }
            }
        }
    }

    private fun applyWsEnvelope(envelope: WsEnvelope) {
        val json = api.json
        runCatching {
            when (envelope.event) {
                "task.updated" -> {
                    val task = json.decodeFromJsonElement<TaskItem>(envelope.payload)
                    _uiState.update { cur ->
                        val nextTasks = if (task.archived) {
                            cur.tasks.filterNot { it.id == task.id }
                        } else if (cur.tasks.any { it.id == task.id }) {
                            cur.tasks.map { if (it.id == task.id) task else it }
                        } else {
                            listOf(task) + cur.tasks
                        }
                        syncHomeWidget(nextTasks, cur.approvals)
                        cur.copy(tasks = nextTasks)
                    }
                }

                "task.deleted" -> {
                    val deleted = json.decodeFromJsonElement<Map<String, String>>(envelope.payload)
                    val id = deleted["id"] ?: return
                    _uiState.update { cur ->
                        cur.copy(
                            tasks = cur.tasks.filterNot { it.id == id },
                            selectedTaskId = if (cur.selectedTaskId == id) null else cur.selectedTaskId
                        )
                    }
                }

                "run.updated" -> {
                    val run = json.decodeFromJsonElement<RunItem>(envelope.payload)
                    _uiState.update { cur ->
                        val list = cur.runsByTask[run.taskId].orEmpty()
                        val next = if (list.any { it.id == run.id }) {
                            list.map { if (it.id == run.id) run else it }
                        } else {
                            list + run
                        }
                        cur.copy(runsByTask = cur.runsByTask + (run.taskId to next))
                    }
                    if (run.status == "completed" && _uiState.value.selectedTaskId == run.taskId) {
                        loadTaskDetails(run.taskId)
                    }
                }

                "node.appended" -> {
                    val node = json.decodeFromJsonElement<EventNode>(envelope.payload)
                    viewModelScope.launch {
                        flushPendingNodeDeltas()
                        _uiState.update { cur ->
                            val list = cur.nodesByTask[node.taskId].orEmpty()
                            val next = if (list.any { it.id == node.id }) {
                                list.map { if (it.id == node.id) node else it }
                            } else {
                                list + node
                            }
                            cur.copy(nodesByTask = cur.nodesByTask + (node.taskId to next))
                        }
                    }
                }

                "node.delta" -> {
                    val delta = json.decodeFromJsonElement<NodeDeltaPayload>(envelope.payload)
                    enqueueNodeDelta(delta)
                }

                "plugins.updated" -> {
                    refreshPlugins()
                }

                "browser.activity_changed" -> {
                    val state = json.decodeFromJsonElement<BrowserActivityState>(envelope.payload)
                    _uiState.update { cur -> cur.copy(browserActivity = state) }
                }

                "browser.origin_approval_requested" -> {
                    val req = json.decodeFromJsonElement<BrowserOriginApprovalRequest>(envelope.payload)
                    _uiState.update { cur ->
                        cur.copy(
                            browserOriginApprovals = listOf(req) + cur.browserOriginApprovals.filterNot { it.requestId == req.requestId }
                        )
                    }
                }

                "browser.origin_approval_resolved" -> {
                    val resolved = json.decodeFromJsonElement<BrowserOriginApprovalResolved>(envelope.payload)
                    _uiState.update { cur ->
                        cur.copy(
                            browserOriginApprovals = cur.browserOriginApprovals.filterNot { it.requestId == resolved.requestId }
                        )
                    }
                }

                "approval.requested" -> {
                    val req = json.decodeFromJsonElement<ApprovalRequest>(envelope.payload)
                    _uiState.update { cur ->
                        val next = listOf(req) + cur.approvals.filterNot { it.id == req.id }
                        syncHomeWidget(cur.tasks, next)
                        cur.copy(approvals = next)
                    }
                }

                "approval.resolved" -> {
                    val req = json.decodeFromJsonElement<ApprovalRequest>(envelope.payload)
                    _uiState.update { cur ->
                        val next = cur.approvals.filterNot { it.id == req.id }
                        syncHomeWidget(cur.tasks, next)
                        cur.copy(approvals = next)
                    }
                }

                "question.requested" -> {
                    val q = json.decodeFromJsonElement<UserQuestionRequest>(envelope.payload)
                    _uiState.update { cur ->
                        cur.copy(questions = listOf(q) + cur.questions.filterNot { it.id == q.id })
                    }
                }

                "question.resolved" -> {
                    val q = json.decodeFromJsonElement<UserQuestionRequest>(envelope.payload)
                    _uiState.update { cur ->
                        cur.copy(questions = cur.questions.filterNot { it.id == q.id })
                    }
                }

                "bot.message" -> {
                    val msg = json.decodeFromJsonElement<BotMessage>(envelope.payload)
                    _uiState.update { cur ->
                        val existing = cur.botState.messages
                        val next = if (existing.any { it.id == msg.id }) {
                            existing.map { if (it.id == msg.id) msg else it }
                        } else {
                            existing + msg
                        }
                        cur.copy(botState = cur.botState.copy(messages = next))
                    }
                }

                "bot.delta" -> {
                    val d = json.decodeFromJsonElement<BotDeltaPayload>(envelope.payload)
                    if (d.channel == "thought") return
                    _uiState.update { cur ->
                        val existing = cur.botState.messages
                        val idx = existing.indexOfFirst { it.id == d.messageId }
                        val next = if (idx >= 0) {
                            existing.mapIndexed { i, m ->
                                if (i == idx) m.copy(content = m.content + d.delta) else m
                            }
                        } else {
                            existing + BotMessage(
                                id = d.messageId,
                                role = "assistant",
                                content = d.delta,
                                status = if (d.done) "done" else "streaming"
                            )
                        }
                        cur.copy(botState = cur.botState.copy(messages = next))
                    }
                }
            }
        }
    }

    private fun syncHomeWidget(tasks: List<TaskItem>, approvals: List<ApprovalRequest>) {
        val runningCount = tasks.count { it.status == "running" }
        val summary = when {
            approvals.isNotEmpty() -> approvals.first().title
            runningCount > 0 -> tasks.firstOrNull { it.status == "running" }?.title ?: "执行中"
            else -> "桌面端在线 · 暂无运行中任务"
        }
        PhasorStatusWidgetProvider.updateSnapshot(
            context = getApplication(),
            runningTasks = runningCount,
            pendingApprovals = approvals.size,
            summary = summary,
            pendingApprovalId = approvals.firstOrNull()?.id
        )
    }

    override fun onCleared() {
        super.onCleared()
        voice.release()
        ws.disconnect()
    }
}
