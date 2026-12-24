package dev.phasor.mobile

import android.content.Intent
import android.os.Bundle
import android.view.WindowManager
import androidx.activity.compose.BackHandler
import androidx.activity.compose.setContent
import androidx.activity.enableEdgeToEdge
import androidx.activity.viewModels
import androidx.biometric.BiometricManager
import androidx.biometric.BiometricPrompt
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.*
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.rounded.ChatBubbleOutline
import androidx.compose.material.icons.rounded.Fingerprint
import androidx.compose.material.icons.rounded.LaptopMac
import androidx.compose.material.icons.rounded.SmartToy
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.unit.dp
import androidx.core.content.ContextCompat
import androidx.fragment.app.FragmentActivity
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import dev.phasor.mobile.ui.PhasorViewModel
import dev.phasor.mobile.ui.components.BrowserActivityHudBanner
import dev.phasor.mobile.ui.components.BrowserOriginApprovalCard
import dev.phasor.mobile.ui.screens.*
import dev.phasor.mobile.ui.theme.PhasorColors
import dev.phasor.mobile.ui.theme.PhasorTheme

class MainActivity : FragmentActivity() {
    private val viewModel: PhasorViewModel by viewModels()

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        enableEdgeToEdge()
        intent?.dataString?.let { viewModel.handleIncomingDeepLink(it) }

        setContent {
            PhasorTheme {
                PhasorAndroidApp(
                    viewModel = viewModel,
                    onRequestBiometricUnlock = { promptBiometricUnlock() },
                    onUpdateSecureWindow = { locked ->
                        if (locked) {
                            window.addFlags(WindowManager.LayoutParams.FLAG_SECURE)
                        } else {
                            window.clearFlags(WindowManager.LayoutParams.FLAG_SECURE)
                        }
                    }
                )
            }
        }
    }

    override fun onStart() {
        super.onStart()
        viewModel.onAppForeground()
    }

    override fun onStop() {
        if (!isChangingConfigurations) {
            viewModel.onAppBackground()
        }
        super.onStop()
    }

    override fun onNewIntent(intent: Intent) {
        super.onNewIntent(intent)
        intent.dataString?.let { viewModel.handleIncomingDeepLink(it) }
    }

    private fun promptBiometricUnlock() {
        val manager = BiometricManager.from(this)
        val authenticators = BiometricManager.Authenticators.BIOMETRIC_STRONG or
            BiometricManager.Authenticators.DEVICE_CREDENTIAL
        if (manager.canAuthenticate(authenticators) != BiometricManager.BIOMETRIC_SUCCESS) {
            viewModel.markUnlocked()
            return
        }
        val executor = ContextCompat.getMainExecutor(this)
        val prompt = BiometricPrompt(
            this,
            executor,
            object : BiometricPrompt.AuthenticationCallback() {
                override fun onAuthenticationSucceeded(result: BiometricPrompt.AuthenticationResult) {
                    viewModel.markUnlocked()
                }
            }
        )
        val info = BiometricPrompt.PromptInfo.Builder()
            .setTitle("解锁 Phasor 工作台")
            .setSubtitle("验证身份以访问已配对的桌面主机")
            .setAllowedAuthenticators(authenticators)
            .build()
        prompt.authenticate(info)
    }
}

@OptIn(ExperimentalMaterial3Api::class)
@Composable
private fun PhasorAndroidApp(
    viewModel: PhasorViewModel,
    onRequestBiometricUnlock: () -> Unit,
    onUpdateSecureWindow: (Boolean) -> Unit = {}
) {
    val state by viewModel.uiState.collectAsStateWithLifecycle()
    var bottomTab by remember { mutableIntStateOf(0) } // 0=任务, 1=助手, 2=主机
    var addingHost by remember { mutableStateOf(false) }
    var hostIdWhenAddingStarted by remember { mutableStateOf<String?>(null) }
    var showApprovalsSheet by remember { mutableStateOf(false) }
    var showPluginsSheet by remember { mutableStateOf(false) }

    LaunchedEffect(state.unlocked, state.biometricLockEnabled) {
        onUpdateSecureWindow(!state.unlocked && state.biometricLockEnabled)
        if (!state.unlocked && state.biometricLockEnabled) {
            onRequestBiometricUnlock()
        }
    }

    LaunchedEffect(state.pendingOpenApprovalsSheet, state.requestedTab) {
        if (state.requestedTab != null) {
            bottomTab = state.requestedTab!!
        }
        if (state.pendingOpenApprovalsSheet) {
            showApprovalsSheet = true
        }
        if (state.pendingOpenApprovalsSheet || state.requestedTab != null) {
            viewModel.consumePendingNavigation()
        }
    }

    LaunchedEffect(state.activeHost?.id) {
        if (addingHost && state.activeHost != null && state.activeHost?.id != hostIdWhenAddingStarted) {
            addingHost = false
        }
    }

    if (!state.unlocked) {
        Box(
            modifier = Modifier
                .fillMaxSize()
                .background(PhasorColors.PorcelainCanvas),
            contentAlignment = Alignment.Center
        ) {
            Column(
                horizontalAlignment = Alignment.CenterHorizontally,
                verticalArrangement = Arrangement.spacedBy(12.dp)
            ) {
                Icon(
                    Icons.Rounded.Fingerprint,
                    contentDescription = null,
                    tint = PhasorColors.M3Primary,
                    modifier = Modifier.size(48.dp)
                )
                Text("Phasor 已锁定", style = MaterialTheme.typography.titleLarge)
                Button(onClick = onRequestBiometricUnlock) {
                    Text("验证指纹 / 面容解锁")
                }
            }
        }
        return
    }

    val activeHost = state.activeHost
    if (activeHost == null || addingHost) {
        BackHandler(enabled = addingHost && activeHost != null) {
            addingHost = false
            viewModel.clearError()
        }
        HostConnectScreen(
            hosts = state.hosts,
            pairingBusy = state.pairingBusy,
            errorBanner = state.errorBanner,
            onCancel = if (addingHost && activeHost != null) {
                {
                    addingHost = false
                    viewModel.clearError()
                }
            } else {
                null
            },
            onScanQr = { raw ->
                viewModel.pairFromScannedText(raw)
            },
            onPairManual = { url, code, token, name ->
                viewModel.pairAndConnect(url, code, token, name)
            },
            onSelectHost = { host ->
                addingHost = false
                viewModel.selectHost(host)
            },
            onRemoveHost = { viewModel.removeHost(it) }
        )
        return
    }

    val selectedTask = state.tasks.firstOrNull { it.id == state.selectedTaskId }
    if (selectedTask != null) {
        TaskDetailScreen(
            task = selectedTask,
            allTasks = state.tasks,
            agents = state.agents,
            runs = state.runsByTask[selectedTask.id].orEmpty(),
            nodes = state.nodesByTask[selectedTask.id].orEmpty(),
            diff = state.diffByTask[selectedTask.id],
            approvals = state.approvals.filter { it.taskId == selectedTask.id },
            questions = state.questions.filter { it.taskId == selectedTask.id },
            sendingPrompt = state.sendingPrompt,
            autoSubmitVoice = state.autoSubmitVoice,
            voiceState = state.voiceState,
            onBack = { viewModel.selectTask(null) },
            onRefresh = { viewModel.loadTaskDetails(selectedTask.id) },
            onSelectTask = { viewModel.selectTask(it) },
            onSendPrompt = { prompt -> viewModel.sendTaskPrompt(selectedTask.id, prompt) },
            onCancelRun = { viewModel.cancelActiveRun(selectedTask.id) },
            onToggleVoice = { onText -> viewModel.toggleVoiceInput(selectedTask.id, onText) },
            onStopVoice = { viewModel.stopVoiceListening() },
            onToggleAutoSubmitVoice = { viewModel.setAutoSubmitVoice(it) },
            onToggleSpeak = { msgId, text -> viewModel.toggleSpeakMessage(msgId, text) },
            onResolveApproval = { id, decision, optionId ->
                viewModel.resolveApproval(id, decision, optionId)
            },
            onAnswerQuestion = { id, answers, cancelled ->
                viewModel.answerQuestion(id, answers, cancelled)
            },
            onUpdateTaskSettings = { agentId, model, mode ->
                viewModel.updateTaskSettings(
                    taskId = selectedTask.id,
                    activeAgentId = agentId,
                    activeModel = model,
                    executionMode = mode
                )
            },
            onFollowUpDelegation = { runId, prompt ->
                viewModel.followUpDelegation(selectedTask.id, runId, prompt)
            },
            onCreateSubTopic = { parentId, title, agentId, worktreeMode, prompt ->
                viewModel.createSubTopic(parentId, title, agentId, worktreeMode, prompt)
            },
            onMergeSubTopic = {
                viewModel.mergeSubTopicToParent(selectedTask.id, autoContinueParent = true)
            },
            browserActivity = state.browserActivity?.takeIf {
                it.taskId.isBlank() || it.taskId == selectedTask.id
            },
            browserOriginApprovals = state.browserOriginApprovals.filter {
                it.taskId.isBlank() || it.taskId == selectedTask.id
            },
            browserBusy = state.browserBusy,
            onStopBrowser = { viewModel.stopBrowserActivity(selectedTask.id) },
            onDecideBrowserOrigin = { reqId, decision ->
                viewModel.decideBrowserOriginApproval(reqId, decision)
            }
        )
        return
    }

    val pendingCount = state.approvals.size + state.questions.size + state.browserOriginApprovals.size

    if (showApprovalsSheet) {
        ModalBottomSheet(
            onDismissRequest = { showApprovalsSheet = false },
            containerColor = PhasorColors.PorcelainCanvas
        ) {
            Box(
                modifier = Modifier
                    .fillMaxWidth()
                    .heightIn(min = 280.dp, max = 580.dp)
            ) {
                ApprovalsInboxScreen(
                    approvals = state.approvals,
                    questions = state.questions,
                    onResolveApproval = { id, decision, optionId ->
                        viewModel.resolveApproval(id, decision, optionId)
                    },
                    onAnswerQuestion = { id, answers, cancelled ->
                        viewModel.answerQuestion(id, answers, cancelled)
                    }
                )
            }
        }
    }

    if (showPluginsSheet) {
        MobilePluginMarketplaceSheet(
            installedPlugins = state.installedPlugins,
            marketplacePlugins = state.marketplacePlugins,
            loading = state.loadingPlugins,
            busyPluginId = state.pluginBusyId,
            statusBanner = state.pluginStatusMessage,
            onRefresh = { viewModel.refreshPlugins(forceMarketplace = true) },
            onInstall = { viewModel.installMarketplacePlugin(it) },
            onToggleEnabled = { id, enabled -> viewModel.togglePluginEnabled(id, enabled) },
            onTrustPlugin = { viewModel.trustPlugin(it) },
            onSaveConfig = { id, cfg -> viewModel.savePluginConfig(id, cfg) },
            onSyncTasks = { viewModel.syncTaskPlugin(it) },
            onUninstall = { viewModel.uninstallPlugin(it) },
            onDismiss = { showPluginsSheet = false }
        )
    }

    Scaffold(
        containerColor = PhasorColors.PorcelainCanvas,
        bottomBar = {
            NavigationBar(
                containerColor = PhasorColors.M3SurfaceContainer,
                tonalElevation = 0.dp
            ) {
                NavigationBarItem(
                    selected = bottomTab == 0,
                    onClick = { bottomTab = 0 },
                    colors = NavigationBarItemDefaults.colors(
                        selectedIconColor = PhasorColors.M3OnPrimaryContainer,
                        selectedTextColor = PhasorColors.M3OnPrimaryContainer,
                        indicatorColor = PhasorColors.M3SecondaryContainer,
                        unselectedIconColor = PhasorColors.InkSecondary,
                        unselectedTextColor = PhasorColors.InkSecondary
                    ),
                    icon = {
                        BadgedBox(
                            badge = {
                                if (pendingCount > 0) {
                                    Badge(
                                        containerColor = PhasorColors.Amber,
                                        contentColor = Color.White
                                    ) { Text("$pendingCount") }
                                }
                            }
                        ) {
                            Icon(Icons.Rounded.ChatBubbleOutline, contentDescription = "任务")
                        }
                    },
                    label = { Text("任务") }
                )
                NavigationBarItem(
                    selected = bottomTab == 1,
                    onClick = { bottomTab = 1 },
                    colors = NavigationBarItemDefaults.colors(
                        selectedIconColor = PhasorColors.M3OnPrimaryContainer,
                        selectedTextColor = PhasorColors.M3OnPrimaryContainer,
                        indicatorColor = PhasorColors.M3SecondaryContainer,
                        unselectedIconColor = PhasorColors.InkSecondary,
                        unselectedTextColor = PhasorColors.InkSecondary
                    ),
                    icon = { Icon(Icons.Rounded.SmartToy, contentDescription = "助手") },
                    label = { Text("助手") }
                )
                NavigationBarItem(
                    selected = bottomTab == 2,
                    onClick = { bottomTab = 2 },
                    colors = NavigationBarItemDefaults.colors(
                        selectedIconColor = PhasorColors.M3OnPrimaryContainer,
                        selectedTextColor = PhasorColors.M3OnPrimaryContainer,
                        indicatorColor = PhasorColors.M3SecondaryContainer,
                        unselectedIconColor = PhasorColors.InkSecondary,
                        unselectedTextColor = PhasorColors.InkSecondary
                    ),
                    icon = { Icon(Icons.Rounded.LaptopMac, contentDescription = "主机") },
                    label = { Text("主机") }
                )
            }
        }
    ) { padding ->
        Column(
            modifier = Modifier
                .fillMaxSize()
                .padding(padding)
        ) {
            state.browserActivity?.takeIf { it.isActive }?.let { activeBrowser ->
                BrowserActivityHudBanner(
                    activity = activeBrowser,
                    busy = state.browserBusy,
                    onStop = { viewModel.stopBrowserActivity(activeBrowser.taskId.ifBlank { null }) },
                    modifier = Modifier.padding(horizontal = 14.dp, vertical = 6.dp)
                )
            }
            state.browserOriginApprovals.firstOrNull()?.let { originReq ->
                BrowserOriginApprovalCard(
                    request = originReq,
                    busy = state.browserBusy,
                    onDecide = { decision ->
                        viewModel.decideBrowserOriginApproval(originReq.requestId, decision)
                    },
                    modifier = Modifier.padding(horizontal = 14.dp, vertical = 6.dp)
                )
            }
            Box(
                modifier = Modifier
                    .fillMaxWidth()
                    .weight(1f)
            ) {
            when (bottomTab) {
                0 -> TasksScreen(
                    hostName = activeHost.name,
                    connectionState = state.connectionState,
                    tasks = state.tasks,
                    agents = state.agents,
                    approvals = state.approvals,
                    questions = state.questions,
                    diffByTask = state.diffByTask,
                    loading = state.loadingTasks,
                    availableUpdate = if (state.updateBannerDismissed) null else state.availableUpdate,
                    downloadingUpdate = state.downloadingUpdate,
                    downloadProgress = state.downloadProgress,
                    downloadedReady = !state.downloadedApkPath.isNullOrBlank(),
                    updateStatusMessage = state.updateStatusMessage,
                    onRefresh = { viewModel.refreshWorkspace() },
                    onSelectTask = { viewModel.selectTask(it) },
                    onOpenApprovals = { showApprovalsSheet = true },
                    onTriggerUpdate = { viewModel.downloadAndInstallUpdate() },
                    onDismissUpdate = { viewModel.dismissUpdateBanner() },
                    onCreateTask = { title, repo, agent, prompt, desc, useWorktree ->
                        viewModel.createTask(title, repo, agent, prompt, desc, useWorktree)
                    }
                )

                1 -> BotScreen(
                    botState = state.botState,
                    sending = state.sendingBot,
                    autoSubmitVoice = state.autoSubmitVoice,
                    voiceState = state.voiceState,
                    onSend = { viewModel.sendBotMessage(it) },
                    onCancel = { viewModel.cancelBot() },
                    onToggleVoice = { onText -> viewModel.toggleVoiceInput(null, onText) },
                    onStopVoice = { viewModel.stopVoiceListening() },
                    onToggleSpeak = { msgId, text -> viewModel.toggleSpeakMessage(msgId, text) }
                )

                2 -> HostsSettingsScreen(
                    hosts = state.hosts,
                    activeHost = activeHost,
                    health = state.hostHealth,
                    connectionState = state.connectionState,
                    biometricLockEnabled = state.biometricLockEnabled,
                    autoSubmitVoice = state.autoSubmitVoice,
                    installedPluginCount = state.installedPlugins.size,
                    availableUpdate = state.availableUpdate,
                    checkingUpdate = state.checkingUpdate,
                    downloadingUpdate = state.downloadingUpdate,
                    downloadProgress = state.downloadProgress,
                    downloadedReady = !state.downloadedApkPath.isNullOrBlank(),
                    updateStatusMessage = state.updateStatusMessage,
                    onSelectHost = { viewModel.selectHost(it) },
                    onRemoveHost = { viewModel.removeHost(it) },
                    onAddNewHost = {
                        hostIdWhenAddingStarted = activeHost.id
                        viewModel.clearError()
                        addingHost = true
                    },
                    onOpenPlugins = {
                        viewModel.refreshPlugins()
                        showPluginsSheet = true
                    },
                    onToggleBiometric = { viewModel.setBiometricLock(it) },
                    onToggleAutoSubmitVoice = { viewModel.setAutoSubmitVoice(it) },
                    onCheckUpdates = { viewModel.checkForUpdates(manual = true) },
                    onInstallUpdate = { viewModel.downloadAndInstallUpdate() }
                )
            }
            }
        }
    }
}
