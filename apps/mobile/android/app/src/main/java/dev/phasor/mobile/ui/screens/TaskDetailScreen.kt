package dev.phasor.mobile.ui.screens

import android.Manifest
import android.content.pm.PackageManager
import androidx.activity.compose.BackHandler
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.horizontalScroll
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.LazyRow
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.lazy.rememberLazyListState
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.rounded.ArrowBack
import androidx.compose.material.icons.automirrored.rounded.CallMerge
import androidx.compose.material.icons.automirrored.rounded.Send
import androidx.compose.material.icons.rounded.AccountTree
import androidx.compose.material.icons.rounded.Add
import androidx.compose.material.icons.rounded.ArrowDownward
import androidx.compose.material.icons.rounded.Check
import androidx.compose.material.icons.rounded.ChevronRight
import androidx.compose.material.icons.rounded.Close
import androidx.compose.material.icons.rounded.Code
import androidx.compose.material.icons.rounded.ExpandLess
import androidx.compose.material.icons.rounded.ExpandMore
import androidx.compose.material.icons.rounded.Hub
import androidx.compose.material.icons.rounded.Mic
import androidx.compose.material.icons.rounded.MicOff
import androidx.compose.material.icons.rounded.Refresh
import androidx.compose.material.icons.rounded.Stop
import androidx.compose.material.icons.rounded.Timeline
import androidx.compose.material.icons.rounded.Tune
import androidx.compose.material.icons.rounded.VerifiedUser
import androidx.compose.material.icons.rounded.VolumeOff
import androidx.compose.material.icons.rounded.VolumeUp
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.hapticfeedback.HapticFeedbackType
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.platform.LocalHapticFeedback
import androidx.compose.ui.text.font.FontFamily
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.core.content.ContextCompat
import dev.phasor.mobile.data.VoiceUiState
import dev.phasor.mobile.model.*
import dev.phasor.mobile.ui.components.AgentBrandIcon
import dev.phasor.mobile.ui.components.BrowserActivityHudBanner
import dev.phasor.mobile.ui.components.BrowserOriginApprovalCard
import dev.phasor.mobile.ui.components.ModelBrandIcon
import dev.phasor.mobile.ui.components.PhasorMarkdownText
import dev.phasor.mobile.ui.components.ProcessTraceIcon
import dev.phasor.mobile.ui.components.ProcessTraceKind
import dev.phasor.mobile.ui.components.StructuredDiffViewer
import dev.phasor.mobile.ui.components.agentDisplayName
import dev.phasor.mobile.ui.components.classifyTraceKind
import dev.phasor.mobile.ui.components.shortModelLabel
import dev.phasor.mobile.ui.theme.PhasorColors
import kotlinx.coroutines.launch
import kotlinx.serialization.json.contentOrNull
import kotlinx.serialization.json.jsonPrimitive

private sealed interface ConversationBlock {
    val key: String

    data class UserPrompt(val node: EventNode) : ConversationBlock {
        override val key: String = "prompt_${node.id}"
    }

    data class ProcessGroup(val nodes: List<EventNode>) : ConversationBlock {
        override val key: String = "proc_${nodes.first().id}"
    }

    data class DelegationItem(val node: EventNode, val delegatedRunId: String?, val targetAgentId: String) : ConversationBlock {
        override val key: String = "del_${node.id}"
    }

    data class AssistantMessage(val node: EventNode) : ConversationBlock {
        override val key: String = "msg_${node.id}"
    }

    data class ErrorNotice(val node: EventNode) : ConversationBlock {
        override val key: String = "err_${node.id}"
    }
}

private enum class WorkbenchSheetMode {
    CONTROL,
    APPROVALS,
    DIFF,
    TRACE,
    NEW_SUBTOPIC
}

private fun groupConversationBlocks(nodes: List<EventNode>): List<ConversationBlock> {
    val result = mutableListOf<ConversationBlock>()
    val pendingProcess = mutableListOf<EventNode>()

    fun flushProcess() {
        if (pendingProcess.isNotEmpty()) {
            result.add(ConversationBlock.ProcessGroup(pendingProcess.toList()))
            pendingProcess.clear()
        }
    }

    for (node in nodes) {
        // Skip internal subagent children from top-level conversation (shown inside trace sheet)
        val hasParentToolUse = !node.meta["parentToolUseId"]?.jsonPrimitive?.contentOrNull.isNullOrBlank()
        if (hasParentToolUse) continue

        when (node.type) {
            "prompt" -> {
                flushProcess()
                result.add(ConversationBlock.UserPrompt(node))
            }

            "delegation" -> {
                flushProcess()
                val delRunId = node.meta["delegatedRunId"]?.jsonPrimitive?.contentOrNull
                    ?: node.meta["childRunId"]?.jsonPrimitive?.contentOrNull
                    ?: node.meta["runId"]?.jsonPrimitive?.contentOrNull
                val targetAgent = node.meta["targetAgentId"]?.jsonPrimitive?.contentOrNull
                    ?: node.meta["agentId"]?.jsonPrimitive?.contentOrNull
                    ?: node.agentId.ifBlank { "claude" }
                result.add(ConversationBlock.DelegationItem(node, delRunId, targetAgent))
            }

            "thought", "tool_call", "tool_result", "status", "handover" -> {
                pendingProcess.add(node)
            }

            "error" -> {
                flushProcess()
                result.add(ConversationBlock.ErrorNotice(node))
            }

            "message" -> {
                flushProcess()
                result.add(ConversationBlock.AssistantMessage(node))
            }
        }
    }
    flushProcess()
    return result
}

@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun TaskDetailScreen(
    task: TaskItem,
    allTasks: List<TaskItem>,
    agents: List<AgentDetection>,
    runs: List<RunItem>,
    nodes: List<EventNode>,
    diff: DiffResponse?,
    approvals: List<ApprovalRequest>,
    questions: List<UserQuestionRequest>,
    sendingPrompt: Boolean,
    autoSubmitVoice: Boolean = false,
    voiceState: VoiceUiState = VoiceUiState(),
    onBack: () -> Unit,
    onRefresh: () -> Unit,
    onSelectTask: (String) -> Unit,
    onSendPrompt: (String) -> Unit,
    onCancelRun: () -> Unit,
    onToggleVoice: ((String) -> Unit) -> Unit = {},
    onStopVoice: () -> Unit = {},
    onToggleAutoSubmitVoice: (Boolean) -> Unit = {},
    onToggleSpeak: (messageId: String, text: String) -> Unit = { _, _ -> },
    onResolveApproval: (String, String, String?) -> Unit,
    onAnswerQuestion: (String, Map<String, List<String>>, Boolean) -> Unit,
    onUpdateTaskSettings: (agentId: String?, model: String?, executionMode: String?) -> Unit,
    onFollowUpDelegation: (runId: String, prompt: String) -> Unit,
    onCreateSubTopic: (parentTaskId: String, title: String, agentId: String, worktreeMode: String, initialPrompt: String) -> Unit,
    onMergeSubTopic: () -> Unit,
    browserActivity: BrowserActivityState? = null,
    browserOriginApprovals: List<BrowserOriginApprovalRequest> = emptyList(),
    browserBusy: Boolean = false,
    onStopBrowser: () -> Unit = {},
    onDecideBrowserOrigin: (requestId: String, decision: String) -> Unit = { _, _ -> }
) {
    var promptText by remember { mutableStateOf("") }
    var sheetMode by remember { mutableStateOf<WorkbenchSheetMode?>(null) }
    var activeDelegation by remember { mutableStateOf<ConversationBlock.DelegationItem?>(null) }
    val context = LocalContext.current
    val haptics = LocalHapticFeedback.current
    val coroutineScope = rememberCoroutineScope()

    BackHandler(onBack = onBack)
    val isRunning = remember(runs) {
        runs.any { it.status == "running" || it.status == "queued" }
    }

    val startVoiceCapture: () -> Unit = {
        onToggleVoice { recognized ->
            val merged = if (promptText.isBlank()) recognized else "${promptText.trim()} $recognized"
            if (autoSubmitVoice && !isRunning && !sendingPrompt && merged.isNotBlank()) {
                promptText = ""
                onSendPrompt(merged)
            } else {
                promptText = merged
            }
        }
    }

    val micPermissionLauncher = rememberLauncherForActivityResult(
        ActivityResultContracts.RequestPermission()
    ) { granted ->
        if (granted) {
            startVoiceCapture()
        }
    }

    val chatListState = rememberLazyListState()
    val blocks = remember(nodes) { groupConversationBlocks(nodes) }

    // Sub-topic hierarchy resolution
    val rootTaskId = task.parentTaskId ?: task.id
    val rootTask = remember(allTasks, rootTaskId) {
        allTasks.firstOrNull { it.id == rootTaskId } ?: task
    }
    val subTopics = remember(allTasks, rootTaskId) {
        allTasks.filter { it.parentTaskId == rootTaskId }
    }
    val showSubTopicStrip = task.parentTaskId != null || subTopics.isNotEmpty()
    val pendingBadgeCount = approvals.size + questions.size
    val changedFileCount = diff?.changedFiles?.size ?: 0
    val workbenchBadge = pendingBadgeCount + changedFileCount
    val modelShort = remember(task.activeModel) { shortModelLabel(task.activeModel) }

    val isAtBottom by remember {
        derivedStateOf {
            val layoutInfo = chatListState.layoutInfo
            val total = layoutInfo.totalItemsCount
            if (total == 0) true
            else {
                val lastVisible = layoutInfo.visibleItemsInfo.lastOrNull()?.index ?: 0
                lastVisible >= total - 2
            }
        }
    }
    var initialScrollDone by remember(task.id) { mutableStateOf(false) }
    val lastNodeContentLen = nodes.lastOrNull()?.content?.length ?: 0

    LaunchedEffect(task.id, blocks.size, lastNodeContentLen) {
        if (blocks.isNotEmpty() && (!initialScrollDone || isAtBottom)) {
            chatListState.scrollToItem(blocks.lastIndex)
            initialScrollDone = true
        }
    }

    // Inline Delegation Detail & Follow-up ModalBottomSheet
    activeDelegation?.let { del ->
        DelegationDetailSheet(
            delegation = del,
            allNodes = nodes,
            runs = runs,
            sending = sendingPrompt,
            onDismiss = { activeDelegation = null },
            onFollowUp = { runId, followUpText ->
                onFollowUpDelegation(runId, followUpText)
            }
        )
    }

    // Control & Workbench ModalBottomSheet
    sheetMode?.let { mode ->
        WorkbenchAndControlSheet(
            mode = mode,
            onChangeMode = { sheetMode = it },
            onDismiss = { sheetMode = null },
            task = task,
            rootTaskId = rootTaskId,
            agents = agents,
            nodes = nodes,
            diff = diff,
            approvals = approvals,
            questions = questions,
            autoSubmitVoice = autoSubmitVoice,
            onToggleAutoSubmitVoice = onToggleAutoSubmitVoice,
            onUpdateTaskSettings = onUpdateTaskSettings,
            onResolveApproval = onResolveApproval,
            onAnswerQuestion = onAnswerQuestion,
            onCreateSubTopic = { title, agentId, worktreeMode, initPrompt ->
                sheetMode = null
                onCreateSubTopic(rootTaskId, title, agentId, worktreeMode, initPrompt)
            }
        )
    }

    Scaffold(
        containerColor = PhasorColors.PorcelainCanvas,
        topBar = {
            Surface(
                color = PhasorColors.CardWhite,
                tonalElevation = 0.dp
            ) {
                Column(modifier = Modifier.statusBarsPadding()) {
                    // Single-row clean App Header
                    Row(
                        modifier = Modifier
                            .fillMaxWidth()
                            .height(56.dp)
                            .padding(horizontal = 8.dp),
                        verticalAlignment = Alignment.CenterVertically,
                        horizontalArrangement = Arrangement.spacedBy(4.dp)
                    ) {
                        IconButton(onClick = onBack) {
                            Icon(
                                Icons.AutoMirrored.Rounded.ArrowBack,
                                contentDescription = "返回",
                                tint = PhasorColors.InkPrimary
                            )
                        }

                        // Title + Authentic Brand & Model Icons
                        Column(
                            modifier = Modifier
                                .weight(1f)
                                .clickable { sheetMode = WorkbenchSheetMode.CONTROL }
                        ) {
                            Text(
                                text = task.title,
                                style = MaterialTheme.typography.titleMedium,
                                maxLines = 1,
                                overflow = TextOverflow.Ellipsis
                            )
                            Row(
                                verticalAlignment = Alignment.CenterVertically,
                                horizontalArrangement = Arrangement.spacedBy(5.dp)
                            ) {
                                AgentBrandIcon(agentId = task.activeAgentId, size = 13.dp)
                                Text(
                                    text = agentDisplayName(task.activeAgentId),
                                    style = MaterialTheme.typography.bodySmall,
                                    fontSize = 11.5.sp,
                                    color = PhasorColors.InkSecondary
                                )
                                if (modelShort.isNotBlank()) {
                                    Text("·", color = PhasorColors.InkMuted, fontSize = 11.sp)
                                    ModelBrandIcon(
                                        modelName = task.activeModel,
                                        fallbackAgentId = task.activeAgentId,
                                        size = 11.dp
                                    )
                                    Text(
                                        text = modelShort,
                                        style = MaterialTheme.typography.labelSmall,
                                        color = PhasorColors.InkMuted,
                                        maxLines = 1,
                                        overflow = TextOverflow.Ellipsis
                                    )
                                }
                            }
                        }

                        // Merge button when viewing a worker sub-topic
                        if (task.parentTaskId != null) {
                            FilledTonalButton(
                                onClick = onMergeSubTopic,
                                contentPadding = PaddingValues(horizontal = 10.dp, vertical = 0.dp),
                                modifier = Modifier.height(34.dp),
                                shape = RoundedCornerShape(999.dp),
                                colors = ButtonDefaults.filledTonalButtonColors(
                                    containerColor = PhasorColors.EmeraldSoft,
                                    contentColor = PhasorColors.Emerald
                                )
                            ) {
                                Icon(
                                    Icons.AutoMirrored.Rounded.CallMerge,
                                    contentDescription = null,
                                    modifier = Modifier.size(15.dp)
                                )
                                Spacer(Modifier.width(4.dp))
                                Text("合并", fontSize = 12.sp, fontWeight = FontWeight.SemiBold)
                            }
                        }

                        // Workbench / Settings Trigger with live badge
                        BadgedBox(
                            badge = {
                                if (workbenchBadge > 0) {
                                    Badge(
                                        containerColor = if (pendingBadgeCount > 0) PhasorColors.Amber else PhasorColors.M3Primary,
                                        contentColor = Color.White
                                    ) { Text("$workbenchBadge") }
                                }
                            }
                        ) {
                            FilledTonalIconButton(
                                onClick = { sheetMode = WorkbenchSheetMode.CONTROL },
                                modifier = Modifier.size(36.dp),
                                colors = IconButtonDefaults.filledTonalIconButtonColors(
                                    containerColor = PhasorColors.M3SurfaceContainer,
                                    contentColor = PhasorColors.InkPrimary
                                )
                            ) {
                                Icon(
                                    Icons.Rounded.Tune,
                                    contentDescription = "工作台与模型配置",
                                    modifier = Modifier.size(18.dp)
                                )
                            }
                        }
                    }

                    // Conditional Single-Row Horizontal Sub-Topic Strip
                    if (showSubTopicStrip) {
                        HorizontalDivider(color = PhasorColors.HairlineBorder, thickness = 0.6.dp)
                        LazyRow(
                            horizontalArrangement = Arrangement.spacedBy(8.dp),
                            contentPadding = PaddingValues(horizontal = 14.dp, vertical = 8.dp)
                        ) {
                            item(key = "root_${rootTask.id}") {
                                val selected = task.id == rootTask.id
                                SubTopicChip(
                                    label = "主控",
                                    agentId = rootTask.activeAgentId,
                                    selected = selected,
                                    running = rootTask.status == "running",
                                    onClick = { onSelectTask(rootTask.id) }
                                )
                            }
                            items(subTopics, key = { it.id }) { sub ->
                                val selected = task.id == sub.id
                                SubTopicChip(
                                    label = sub.title.take(14),
                                    agentId = sub.activeAgentId,
                                    selected = selected,
                                    running = sub.status == "running",
                                    onClick = { onSelectTask(sub.id) }
                                )
                            }
                            item(key = "add_subtopic") {
                                Surface(
                                    onClick = { sheetMode = WorkbenchSheetMode.NEW_SUBTOPIC },
                                    color = PhasorColors.PorcelainCanvas,
                                    shape = RoundedCornerShape(999.dp),
                                    border = BorderStroke(1.dp, PhasorColors.M3OutlineSoft)
                                ) {
                                    Row(
                                        verticalAlignment = Alignment.CenterVertically,
                                        horizontalArrangement = Arrangement.spacedBy(4.dp),
                                        modifier = Modifier.padding(horizontal = 10.dp, vertical = 6.dp)
                                    ) {
                                        Icon(
                                            Icons.Rounded.Add,
                                            contentDescription = null,
                                            tint = PhasorColors.M3Primary,
                                            modifier = Modifier.size(14.dp)
                                        )
                                        Text(
                                            text = "协作",
                                            style = MaterialTheme.typography.labelMedium,
                                            color = PhasorColors.M3Primary
                                        )
                                    }
                                }
                            }
                        }
                    }

                    HorizontalDivider(color = PhasorColors.HairlineBorder, thickness = 0.7.dp)
                }
            }
        },
        bottomBar = {
            // Single-Row Floating Material 3 Tonal Capsule Composer + Voice Feedback Strip
            Column(
                modifier = Modifier
                    .fillMaxWidth()
                    .background(PhasorColors.PorcelainCanvas)
                    .navigationBarsPadding()
                    .imePadding()
                    .padding(horizontal = 12.dp, vertical = 10.dp),
                verticalArrangement = Arrangement.spacedBy(6.dp)
            ) {
                if (voiceState.listening || voiceState.transcribing || !voiceState.error.isNullOrBlank() || !voiceState.toast.isNullOrBlank()) {
                    val (bg, fg, label) = when {
                        !voiceState.error.isNullOrBlank() -> Triple(PhasorColors.RoseSoft, PhasorColors.Rose, voiceState.error)
                        voiceState.listening -> Triple(
                            PhasorColors.RoseSoft,
                            PhasorColors.Rose,
                            voiceState.interimText.ifBlank { "正在聆听，说完点麦克风填入输入框..." }
                        )
                        voiceState.transcribing -> Triple(PhasorColors.SkySoft, PhasorColors.M3Primary, "正在转写并纠偏项目术语...")
                        else -> Triple(PhasorColors.EmeraldSoft, PhasorColors.Emerald, voiceState.toast.orEmpty())
                    }
                    Surface(
                        color = bg,
                        shape = RoundedCornerShape(16.dp),
                        border = BorderStroke(1.dp, fg.copy(alpha = 0.25f)),
                        modifier = Modifier.fillMaxWidth()
                    ) {
                        Row(
                            verticalAlignment = Alignment.CenterVertically,
                            horizontalArrangement = Arrangement.spacedBy(8.dp),
                            modifier = Modifier.padding(horizontal = 12.dp, vertical = 7.dp)
                        ) {
                            if (voiceState.transcribing) {
                                CircularProgressIndicator(
                                    modifier = Modifier.size(13.dp),
                                    strokeWidth = 1.8.dp,
                                    color = fg
                                )
                            } else if (voiceState.listening) {
                                Box(
                                    modifier = Modifier
                                        .size(8.dp)
                                        .clip(CircleShape)
                                        .background(fg)
                                )
                            }
                            Text(
                                text = label,
                                style = MaterialTheme.typography.bodySmall,
                                color = fg,
                                maxLines = 2,
                                overflow = TextOverflow.Ellipsis,
                                modifier = Modifier.weight(1f)
                            )
                            if (voiceState.listening) {
                                Surface(
                                    onClick = onStopVoice,
                                    color = PhasorColors.Rose,
                                    shape = RoundedCornerShape(999.dp)
                                ) {
                                    Text(
                                        text = "完成",
                                        color = Color.White,
                                        style = MaterialTheme.typography.labelSmall,
                                        modifier = Modifier.padding(horizontal = 9.dp, vertical = 3.dp)
                                    )
                                }
                            }
                        }
                    }
                }

                // Quick @Agent & /Slash Chip Bar
                val quickMentions = remember(agents) {
                    val activeIds = agents.filter { it.available }.map { "@${it.id}" }.take(4)
                    (if (activeIds.isNotEmpty()) activeIds else listOf("@claude", "@codex", "@gemini")) +
                        listOf("/compact", "/plan", "/review", "/status")
                }
                LazyRow(
                    horizontalArrangement = Arrangement.spacedBy(6.dp),
                    contentPadding = PaddingValues(horizontal = 2.dp)
                ) {
                    items(quickMentions) { token ->
                        Surface(
                            onClick = {
                                haptics.performHapticFeedback(HapticFeedbackType.TextHandleMove)
                                promptText = if (promptText.isBlank()) {
                                    "$token "
                                } else if (promptText.endsWith(" ")) {
                                    "$promptText$token "
                                } else {
                                    "$promptText $token "
                                }
                            },
                            color = PhasorColors.CardWhite,
                            shape = RoundedCornerShape(999.dp),
                            border = BorderStroke(1.dp, PhasorColors.M3OutlineSoft)
                        ) {
                            Text(
                                text = token,
                                style = MaterialTheme.typography.labelSmall,
                                color = if (token.startsWith("@")) PhasorColors.M3Primary else PhasorColors.InkSecondary,
                                modifier = Modifier.padding(horizontal = 9.dp, vertical = 4.dp)
                            )
                        }
                    }
                }

                Surface(
                    color = PhasorColors.CardWhite,
                    shape = RoundedCornerShape(28.dp),
                    border = BorderStroke(1.dp, PhasorColors.M3OutlineSoft),
                    shadowElevation = 2.dp,
                    modifier = Modifier.fillMaxWidth()
                ) {
                    Row(
                        modifier = Modifier
                            .fillMaxWidth()
                            .padding(horizontal = 6.dp, vertical = 5.dp),
                        verticalAlignment = Alignment.Bottom,
                        horizontalArrangement = Arrangement.spacedBy(4.dp)
                    ) {
                        // `+` Control & Workbench Sheet trigger
                        FilledTonalIconButton(
                            onClick = { sheetMode = WorkbenchSheetMode.CONTROL },
                            modifier = Modifier.size(40.dp),
                            colors = IconButtonDefaults.filledTonalIconButtonColors(
                                containerColor = PhasorColors.M3SurfaceContainer,
                                contentColor = PhasorColors.InkPrimary
                            )
                        ) {
                            Icon(Icons.Rounded.Add, contentDescription = "控制与工作台")
                        }

                        TextField(
                            value = promptText,
                            onValueChange = { promptText = it },
                            placeholder = {
                                Text(
                                    "发指令给 ${agentDisplayName(task.activeAgentId)}...",
                                    style = MaterialTheme.typography.bodyMedium,
                                    color = PhasorColors.InkMuted
                                )
                            },
                            maxLines = 4,
                            colors = TextFieldDefaults.colors(
                                focusedContainerColor = Color.Transparent,
                                unfocusedContainerColor = Color.Transparent,
                                focusedIndicatorColor = Color.Transparent,
                                unfocusedIndicatorColor = Color.Transparent
                            ),
                            modifier = Modifier.weight(1f)
                        )

                        // Native Voice-to-Text Mic Button
                        IconButton(
                            onClick = {
                                if (voiceState.listening) {
                                    onStopVoice()
                                } else {
                                    val granted = ContextCompat.checkSelfPermission(
                                        context,
                                        Manifest.permission.RECORD_AUDIO
                                    ) == PackageManager.PERMISSION_GRANTED
                                    if (granted) {
                                        startVoiceCapture()
                                    } else {
                                        micPermissionLauncher.launch(Manifest.permission.RECORD_AUDIO)
                                    }
                                }
                            },
                            enabled = !voiceState.transcribing,
                            modifier = Modifier
                                .size(40.dp)
                                .clip(CircleShape)
                                .background(
                                    if (voiceState.listening) PhasorColors.RoseSoft else Color.Transparent
                                )
                        ) {
                            Icon(
                                imageVector = if (voiceState.listening) Icons.Rounded.MicOff else Icons.Rounded.Mic,
                                contentDescription = if (voiceState.listening) "停止语音输入" else "语音转文字",
                                tint = if (voiceState.listening) PhasorColors.Rose else PhasorColors.InkSecondary,
                                modifier = Modifier.size(20.dp)
                            )
                        }

                        if (isRunning) {
                            FilledIconButton(
                                onClick = onCancelRun,
                                modifier = Modifier.size(40.dp),
                                colors = IconButtonDefaults.filledIconButtonColors(
                                    containerColor = PhasorColors.RoseSoft,
                                    contentColor = PhasorColors.Rose
                                )
                            ) {
                                Icon(Icons.Rounded.Stop, contentDescription = "停止", modifier = Modifier.size(20.dp))
                            }
                        } else {
                            val canSend = !sendingPrompt && promptText.isNotBlank()
                            FilledIconButton(
                                onClick = {
                                    val text = promptText.trim()
                                    if (text.isNotEmpty()) {
                                        promptText = ""
                                        onSendPrompt(text)
                                    }
                                },
                                enabled = canSend,
                                modifier = Modifier.size(40.dp),
                                colors = IconButtonDefaults.filledIconButtonColors(
                                    containerColor = PhasorColors.M3Primary,
                                    contentColor = Color.White,
                                    disabledContainerColor = PhasorColors.M3SurfaceContainer,
                                    disabledContentColor = PhasorColors.InkMuted
                                )
                            ) {
                                Icon(
                                    Icons.AutoMirrored.Rounded.Send,
                                    contentDescription = "发送",
                                    modifier = Modifier.size(18.dp)
                                )
                            }
                        }
                    }
                }
            }
        }
    ) { padding ->
        Column(
            modifier = Modifier
                .fillMaxSize()
                .padding(padding)
        ) {
            // Live Browser Subagent HUD & Origin Guard Approval (always top-visible when active)
            if (browserActivity != null && browserActivity.isActive) {
                BrowserActivityHudBanner(
                    activity = browserActivity,
                    busy = browserBusy,
                    onStop = onStopBrowser,
                    modifier = Modifier.padding(horizontal = 12.dp, vertical = 6.dp)
                )
            }
            browserOriginApprovals.firstOrNull()?.let { originReq ->
                BrowserOriginApprovalCard(
                    request = originReq,
                    busy = browserBusy,
                    onDecide = { decision -> onDecideBrowserOrigin(originReq.requestId, decision) },
                    modifier = Modifier.padding(horizontal = 12.dp, vertical = 6.dp)
                )
            }

            // Inline Pending Approvals & HITL Questions (always top-visible when waiting)
            approvals.firstOrNull()?.let { approval ->
                InlineApprovalCard(
                    approval = approval,
                    onResolve = { decision, optionId ->
                        onResolveApproval(approval.id, decision, optionId)
                    }
                )
            }
            questions.firstOrNull()?.let { questionReq ->
                InlineQuestionCard(
                    request = questionReq,
                    onSubmit = { answers, cancelled ->
                        onAnswerQuestion(questionReq.id, answers, cancelled)
                    }
                )
            }

            if (blocks.isEmpty() && !isRunning) {
                Box(
                    modifier = Modifier
                        .fillMaxSize()
                        .padding(horizontal = 28.dp),
                    contentAlignment = Alignment.Center
                ) {
                    Column(
                        horizontalAlignment = Alignment.CenterHorizontally,
                        verticalArrangement = Arrangement.spacedBy(10.dp)
                    ) {
                        Box(
                            modifier = Modifier
                                .size(52.dp)
                                .clip(RoundedCornerShape(18.dp))
                                .background(PhasorColors.CardWhite),
                            contentAlignment = Alignment.Center
                        ) {
                            AgentBrandIcon(agentId = task.activeAgentId, size = 30.dp)
                        }
                        Text(
                            text = "${agentDisplayName(task.activeAgentId)} 已就绪",
                            style = MaterialTheme.typography.titleMedium
                        )
                        Text(
                            text = "指令将在桌面端执行，手机实时同步过程与代码变更",
                            style = MaterialTheme.typography.bodySmall,
                            color = PhasorColors.InkMuted
                        )
                    }
                }
            } else {
                Box(modifier = Modifier.fillMaxSize()) {
                    LazyColumn(
                        state = chatListState,
                        modifier = Modifier
                            .fillMaxSize()
                            .padding(horizontal = 14.dp),
                        contentPadding = PaddingValues(top = 12.dp, bottom = 18.dp),
                        verticalArrangement = Arrangement.spacedBy(12.dp)
                    ) {
                    items(blocks, key = { it.key }) { block ->
                        when (block) {
                            is ConversationBlock.UserPrompt -> {
                                Row(
                                    modifier = Modifier.fillMaxWidth(),
                                    horizontalArrangement = Arrangement.End
                                ) {
                                    Surface(
                                        color = PhasorColors.InkPrimary,
                                        shape = RoundedCornerShape(20.dp, 20.dp, 6.dp, 20.dp),
                                        modifier = Modifier.widthIn(max = 310.dp)
                                    ) {
                                        Text(
                                            text = block.node.content,
                                            color = Color.White,
                                            style = MaterialTheme.typography.bodyMedium,
                                            modifier = Modifier.padding(horizontal = 15.dp, vertical = 10.dp)
                                        )
                                    }
                                }
                            }

                            is ConversationBlock.ProcessGroup -> {
                                CollapsibleProcessGroupCard(
                                    nodes = block.nodes,
                                    isLiveRunning = isRunning && block == blocks.lastOrNull()
                                )
                            }

                            is ConversationBlock.DelegationItem -> {
                                InlineDelegationCard(
                                    item = block,
                                    onClick = { activeDelegation = block }
                                )
                            }

                            is ConversationBlock.AssistantMessage -> {
                                AssistantMessageCard(
                                    node = block.node,
                                    fallbackAgentId = task.activeAgentId,
                                    fallbackModel = task.activeModel,
                                    isSpeaking = voiceState.speakingMessageId == block.node.id,
                                    onToggleSpeak = {
                                        onToggleSpeak(
                                            block.node.id,
                                            block.node.content.ifBlank { block.node.title }
                                        )
                                    }
                                )
                            }

                            is ConversationBlock.ErrorNotice -> {
                                Surface(
                                    color = PhasorColors.RoseSoft,
                                    shape = RoundedCornerShape(16.dp),
                                    border = BorderStroke(1.dp, PhasorColors.Rose.copy(alpha = 0.25f)),
                                    modifier = Modifier.fillMaxWidth()
                                ) {
                                    Row(
                                        verticalAlignment = Alignment.Top,
                                        horizontalArrangement = Arrangement.spacedBy(10.dp),
                                        modifier = Modifier.padding(12.dp)
                                    ) {
                                        ProcessTraceIcon(kind = ProcessTraceKind.ERROR, containerSize = 26.dp)
                                        Text(
                                            text = block.node.content.ifBlank { block.node.title },
                                            color = PhasorColors.Rose,
                                            style = MaterialTheme.typography.bodySmall,
                                            modifier = Modifier.weight(1f)
                                        )
                                    }
                                }
                            }
                        }
                    }

                    // Modified Files Summary Card (opens Diff sheet)
                    if (changedFileCount > 0) {
                        item(key = "changed_files_summary") {
                            Surface(
                                onClick = { sheetMode = WorkbenchSheetMode.DIFF },
                                color = PhasorColors.CardWhite,
                                shape = RoundedCornerShape(18.dp),
                                border = BorderStroke(1.dp, PhasorColors.M3OutlineSoft),
                                modifier = Modifier.fillMaxWidth()
                            ) {
                                Row(
                                    verticalAlignment = Alignment.CenterVertically,
                                    horizontalArrangement = Arrangement.spacedBy(10.dp),
                                    modifier = Modifier.padding(horizontal = 14.dp, vertical = 12.dp)
                                ) {
                                    ProcessTraceIcon(kind = ProcessTraceKind.EDIT, containerSize = 30.dp)
                                    Column(modifier = Modifier.weight(1f)) {
                                        Text(
                                            text = "已修改 $changedFileCount 个文件",
                                            style = MaterialTheme.typography.labelMedium
                                        )
                                        Text(
                                            text = diff?.changedFiles?.take(2)?.joinToString(" · ").orEmpty(),
                                            style = MaterialTheme.typography.labelSmall,
                                            color = PhasorColors.InkMuted,
                                            maxLines = 1,
                                            overflow = TextOverflow.Ellipsis
                                        )
                                    }
                                    Text(
                                        text = "查看 Diff",
                                        style = MaterialTheme.typography.labelMedium,
                                        color = PhasorColors.M3Primary
                                    )
                                    Icon(
                                        Icons.Rounded.ChevronRight,
                                        contentDescription = null,
                                        tint = PhasorColors.M3Primary,
                                        modifier = Modifier.size(18.dp)
                                    )
                                }
                            }
                        }
                    }

                    if (isRunning) {
                        item(key = "running_indicator") {
                            Row(
                                verticalAlignment = Alignment.CenterVertically,
                                horizontalArrangement = Arrangement.spacedBy(8.dp),
                                modifier = Modifier.padding(vertical = 4.dp, horizontal = 4.dp)
                            ) {
                                CircularProgressIndicator(
                                    modifier = Modifier.size(14.dp),
                                    strokeWidth = 2.dp,
                                    color = PhasorColors.M3Primary
                                )
                                Text(
                                    text = "桌面端正在实时执行...",
                                    style = MaterialTheme.typography.bodySmall,
                                    color = PhasorColors.M3Primary
                                )
                            }
                        }
                    }
                    }

                    if (!isAtBottom && blocks.isNotEmpty()) {
                        Surface(
                            onClick = {
                                coroutineScope.launch {
                                    chatListState.animateScrollToItem(blocks.lastIndex)
                                }
                            },
                            color = PhasorColors.CardWhite,
                            shape = RoundedCornerShape(999.dp),
                            shadowElevation = 4.dp,
                            border = BorderStroke(1.dp, PhasorColors.M3Primary.copy(alpha = 0.35f)),
                            modifier = Modifier
                                .align(Alignment.BottomCenter)
                                .padding(bottom = 10.dp)
                        ) {
                            Row(
                                verticalAlignment = Alignment.CenterVertically,
                                horizontalArrangement = Arrangement.spacedBy(4.dp),
                                modifier = Modifier.padding(horizontal = 12.dp, vertical = 6.dp)
                            ) {
                                Icon(
                                    Icons.Rounded.ArrowDownward,
                                    contentDescription = "回到底部",
                                    tint = PhasorColors.M3Primary,
                                    modifier = Modifier.size(14.dp)
                                )
                                Text(
                                    text = if (isRunning) "查看最新输出" else "回到底部",
                                    style = MaterialTheme.typography.labelMedium,
                                    color = PhasorColors.M3Primary,
                                    fontSize = 11.5.sp
                                )
                            }
                        }
                    }
                }
            }
        }
    }
}

@Composable
private fun SubTopicChip(
    label: String,
    agentId: String,
    selected: Boolean,
    running: Boolean,
    onClick: () -> Unit
) {
    Surface(
        onClick = onClick,
        color = if (selected) PhasorColors.M3PrimaryContainer else PhasorColors.M3SurfaceContainer,
        shape = RoundedCornerShape(999.dp),
        border = if (selected) BorderStroke(1.dp, PhasorColors.M3Primary.copy(alpha = 0.45f)) else null
    ) {
        Row(
            verticalAlignment = Alignment.CenterVertically,
            horizontalArrangement = Arrangement.spacedBy(6.dp),
            modifier = Modifier.padding(horizontal = 10.dp, vertical = 6.dp)
        ) {
            AgentBrandIcon(agentId = agentId, size = 14.dp)
            Text(
                text = label,
                style = MaterialTheme.typography.labelMedium,
                color = if (selected) PhasorColors.M3OnPrimaryContainer else PhasorColors.InkPrimary,
                maxLines = 1,
                overflow = TextOverflow.Ellipsis
            )
            if (running) {
                Box(
                    modifier = Modifier
                        .size(6.dp)
                        .clip(CircleShape)
                        .background(PhasorColors.M3Primary)
                )
            }
        }
    }
}

@Composable
private fun CollapsibleProcessGroupCard(
    nodes: List<EventNode>,
    isLiveRunning: Boolean
) {
    var expanded by remember(nodes.first().id) { mutableStateOf(false) }
    val leadKind = remember(nodes) { classifyTraceKind(nodes.last()) }
    val latestSummary = remember(nodes) {
        val last = nodes.last()
        last.title.ifBlank {
            if (last.type == "thought") "推理思考" else last.content.take(40)
        }
    }

    Surface(
        onClick = { expanded = !expanded },
        color = PhasorColors.CardWhite,
        shape = RoundedCornerShape(18.dp),
        border = BorderStroke(1.dp, PhasorColors.M3OutlineSoft),
        modifier = Modifier.fillMaxWidth()
    ) {
        Column(modifier = Modifier.padding(horizontal = 12.dp, vertical = 10.dp)) {
            Row(
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.spacedBy(10.dp),
                modifier = Modifier.fillMaxWidth()
            ) {
                ProcessTraceIcon(kind = leadKind, containerSize = 28.dp)
                Column(modifier = Modifier.weight(1f)) {
                    Row(
                        verticalAlignment = Alignment.CenterVertically,
                        horizontalArrangement = Arrangement.spacedBy(6.dp)
                    ) {
                        Text(
                            text = if (isLiveRunning) "正在执行 · ${nodes.size} 步" else "思考与执行 · ${nodes.size} 步",
                            style = MaterialTheme.typography.labelMedium,
                            color = PhasorColors.InkPrimary
                        )
                        if (isLiveRunning) {
                            CircularProgressIndicator(
                                modifier = Modifier.size(11.dp),
                                strokeWidth = 1.6.dp,
                                color = PhasorColors.M3Primary
                            )
                        }
                    }
                    Text(
                        text = latestSummary,
                        style = MaterialTheme.typography.bodySmall,
                        color = PhasorColors.InkMuted,
                        maxLines = 1,
                        overflow = TextOverflow.Ellipsis
                    )
                }
                Icon(
                    imageVector = if (expanded) Icons.Rounded.ExpandLess else Icons.Rounded.ExpandMore,
                    contentDescription = null,
                    tint = PhasorColors.InkSecondary
                )
            }

            if (expanded) {
                Spacer(Modifier.height(10.dp))
                HorizontalDivider(color = PhasorColors.HairlineBorder, thickness = 0.6.dp)
                Spacer(Modifier.height(8.dp))
                Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
                    nodes.forEach { step ->
                        val kind = classifyTraceKind(step)
                        Row(
                            verticalAlignment = Alignment.Top,
                            horizontalArrangement = Arrangement.spacedBy(8.dp),
                            modifier = Modifier.fillMaxWidth()
                        ) {
                            ProcessTraceIcon(kind = kind, containerSize = 24.dp)
                            Column(modifier = Modifier.weight(1f)) {
                                Text(
                                    text = step.title.ifBlank {
                                        if (step.type == "thought") "推理思考" else step.type
                                    },
                                    style = MaterialTheme.typography.labelMedium,
                                    color = PhasorColors.InkPrimary
                                )
                                if (step.content.isNotBlank()) {
                                    Text(
                                        text = step.content.take(360),
                                        style = MaterialTheme.typography.bodySmall,
                                        color = PhasorColors.InkSecondary,
                                        maxLines = 5,
                                        overflow = TextOverflow.Ellipsis
                                    )
                                }
                            }
                        }
                    }
                }
            }
        }
    }
}

@Composable
private fun InlineDelegationCard(
    item: ConversationBlock.DelegationItem,
    onClick: () -> Unit
) {
    val status = item.node.meta["status"]?.jsonPrimitive?.contentOrNull ?: "completed"
    val (pillBg, pillFg, statusLabel) = when (status) {
        "running", "queued" -> Triple(PhasorColors.M3PrimaryContainer, PhasorColors.M3Primary, "执行中")
        "failed" -> Triple(PhasorColors.RoseSoft, PhasorColors.Rose, "失败")
        else -> Triple(PhasorColors.EmeraldSoft, PhasorColors.Emerald, "已完成")
    }

    Surface(
        onClick = onClick,
        color = PhasorColors.CardWhite,
        shape = RoundedCornerShape(20.dp),
        border = BorderStroke(1.dp, PhasorColors.M3Primary.copy(alpha = 0.25f)),
        modifier = Modifier.fillMaxWidth()
    ) {
        Row(
            verticalAlignment = Alignment.CenterVertically,
            horizontalArrangement = Arrangement.spacedBy(12.dp),
            modifier = Modifier.padding(horizontal = 14.dp, vertical = 12.dp)
        ) {
            Box(
                modifier = Modifier
                    .size(36.dp)
                    .clip(CircleShape)
                    .background(PhasorColors.M3SurfaceContainer),
                contentAlignment = Alignment.Center
            ) {
                AgentBrandIcon(agentId = item.targetAgentId, size = 20.dp)
            }
            Column(modifier = Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(3.dp)) {
                Row(
                    verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.spacedBy(6.dp)
                ) {
                    Text(
                        text = item.node.title.ifBlank { "内联委派 · ${agentDisplayName(item.targetAgentId)}" },
                        style = MaterialTheme.typography.labelMedium,
                        maxLines = 1,
                        overflow = TextOverflow.Ellipsis,
                        modifier = Modifier.weight(1f, fill = false)
                    )
                    Surface(color = pillBg, shape = RoundedCornerShape(999.dp)) {
                        Text(
                            text = statusLabel,
                            color = pillFg,
                            style = MaterialTheme.typography.labelSmall,
                            modifier = Modifier.padding(horizontal = 7.dp, vertical = 2.dp)
                        )
                    }
                }
                Text(
                    text = item.node.content.ifBlank { "轻触查看委派过程或继续向该专家追问" },
                    style = MaterialTheme.typography.bodySmall,
                    color = PhasorColors.InkSecondary,
                    maxLines = 2,
                    overflow = TextOverflow.Ellipsis
                )
            }
            Icon(
                Icons.Rounded.ChevronRight,
                contentDescription = null,
                tint = PhasorColors.M3Primary
            )
        }
    }
}

@Composable
private fun AssistantMessageCard(
    node: EventNode,
    fallbackAgentId: String,
    fallbackModel: String?,
    isSpeaking: Boolean = false,
    onToggleSpeak: () -> Unit = {}
) {
    val agentId = node.agentId.ifBlank { fallbackAgentId }
    val modelName = node.meta["model"]?.jsonPrimitive?.contentOrNull ?: fallbackModel
    val modelShort = remember(modelName) { shortModelLabel(modelName) }

    Surface(
        color = PhasorColors.CardWhite,
        shape = RoundedCornerShape(20.dp, 20.dp, 20.dp, 6.dp),
        border = BorderStroke(1.dp, PhasorColors.M3OutlineSoft),
        modifier = Modifier.fillMaxWidth()
    ) {
        Column(
            modifier = Modifier.padding(horizontal = 14.dp, vertical = 12.dp),
            verticalArrangement = Arrangement.spacedBy(8.dp)
        ) {
            // Clean single-line brand header + lightweight TTS read-aloud toggle
            Row(
                modifier = Modifier.fillMaxWidth(),
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.SpaceBetween
            ) {
                Row(
                    verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.spacedBy(6.dp),
                    modifier = Modifier.weight(1f)
                ) {
                    AgentBrandIcon(agentId = agentId, size = 16.dp)
                    Text(
                        text = agentDisplayName(agentId),
                        style = MaterialTheme.typography.labelMedium,
                        color = PhasorColors.InkPrimary
                    )
                    if (modelShort.isNotBlank()) {
                        Surface(
                            color = PhasorColors.M3SurfaceContainer,
                            shape = RoundedCornerShape(999.dp)
                        ) {
                            Row(
                                verticalAlignment = Alignment.CenterVertically,
                                horizontalArrangement = Arrangement.spacedBy(4.dp),
                                modifier = Modifier.padding(horizontal = 7.dp, vertical = 2.dp)
                            ) {
                                ModelBrandIcon(
                                    modelName = modelName,
                                    fallbackAgentId = agentId,
                                    size = 11.dp
                                )
                                Text(
                                    text = modelShort,
                                    style = MaterialTheme.typography.labelSmall,
                                    color = PhasorColors.InkSecondary,
                                    maxLines = 1,
                                    overflow = TextOverflow.Ellipsis
                                )
                            }
                        }
                    }
                }
                IconButton(
                    onClick = onToggleSpeak,
                    modifier = Modifier.size(28.dp)
                ) {
                    Icon(
                        imageVector = if (isSpeaking) Icons.Rounded.VolumeOff else Icons.Rounded.VolumeUp,
                        contentDescription = if (isSpeaking) "停止朗读" else "语音朗读",
                        tint = if (isSpeaking) PhasorColors.M3Primary else PhasorColors.InkMuted,
                        modifier = Modifier.size(16.dp)
                    )
                }
            }

            PhasorMarkdownText(
                content = node.content.ifBlank { node.title },
                textColor = PhasorColors.InkPrimary
            )
        }
    }
}

@OptIn(ExperimentalMaterial3Api::class)
@Composable
private fun DelegationDetailSheet(
    delegation: ConversationBlock.DelegationItem,
    allNodes: List<EventNode>,
    runs: List<RunItem>,
    sending: Boolean,
    onDismiss: () -> Unit,
    onFollowUp: (runId: String, prompt: String) -> Unit
) {
    var followUpText by remember { mutableStateOf("") }
    val runId = delegation.delegatedRunId ?: delegation.node.runId
    val relatedNodes = remember(allNodes, runId) {
        allNodes.filter { it.runId == runId && it.id != delegation.node.id }
    }
    val runInfo = remember(runs, runId) { runs.firstOrNull { it.id == runId } }

    ModalBottomSheet(
        onDismissRequest = onDismiss,
        containerColor = PhasorColors.CardWhite,
        shape = RoundedCornerShape(topStart = 28.dp, topEnd = 28.dp)
    ) {
        Column(
            modifier = Modifier
                .fillMaxWidth()
                .heightIn(min = 340.dp, max = 640.dp)
                .navigationBarsPadding()
                .imePadding()
                .padding(horizontal = 18.dp)
                .padding(bottom = 14.dp),
            verticalArrangement = Arrangement.spacedBy(12.dp)
        ) {
            Row(
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.spacedBy(10.dp)
            ) {
                Box(
                    modifier = Modifier
                        .size(36.dp)
                        .clip(CircleShape)
                        .background(PhasorColors.M3SurfaceContainer),
                    contentAlignment = Alignment.Center
                ) {
                    AgentBrandIcon(agentId = delegation.targetAgentId, size = 20.dp)
                }
                Column(modifier = Modifier.weight(1f)) {
                    Text(
                        text = delegation.node.title.ifBlank { agentDisplayName(delegation.targetAgentId) },
                        style = MaterialTheme.typography.titleMedium,
                        maxLines = 1,
                        overflow = TextOverflow.Ellipsis
                    )
                    Text(
                        text = "委派专家详情 · ${runInfo?.status ?: "completed"}",
                        style = MaterialTheme.typography.bodySmall,
                        color = PhasorColors.InkMuted
                    )
                }
                IconButton(onClick = onDismiss) {
                    Icon(Icons.Rounded.Close, contentDescription = "关闭")
                }
            }

            HorizontalDivider(color = PhasorColors.HairlineBorder)

            LazyColumn(
                modifier = Modifier.weight(1f),
                verticalArrangement = Arrangement.spacedBy(8.dp)
            ) {
                if (delegation.node.content.isNotBlank()) {
                    item(key = "del_summary") {
                        Surface(
                            color = PhasorColors.PorcelainCanvas,
                            shape = RoundedCornerShape(16.dp),
                            modifier = Modifier.fillMaxWidth()
                        ) {
                            Text(
                                text = delegation.node.content,
                                style = MaterialTheme.typography.bodyMedium,
                                modifier = Modifier.padding(12.dp)
                            )
                        }
                    }
                }
                items(relatedNodes, key = { it.id }) { step ->
                    TraceRowCard(node = step)
                }
            }

            // Direct interactive follow-up to delegated specialist
            if (runId.isNotBlank()) {
                Surface(
                    color = PhasorColors.M3SurfaceContainer,
                    shape = RoundedCornerShape(24.dp),
                    modifier = Modifier.fillMaxWidth()
                ) {
                    Row(
                        verticalAlignment = Alignment.CenterVertically,
                        modifier = Modifier.padding(horizontal = 10.dp, vertical = 4.dp)
                    ) {
                        TextField(
                            value = followUpText,
                            onValueChange = { followUpText = it },
                            placeholder = { Text("继续向该委派专家追问...", style = MaterialTheme.typography.bodySmall) },
                            singleLine = true,
                            colors = TextFieldDefaults.colors(
                                focusedContainerColor = Color.Transparent,
                                unfocusedContainerColor = Color.Transparent,
                                focusedIndicatorColor = Color.Transparent,
                                unfocusedIndicatorColor = Color.Transparent
                            ),
                            modifier = Modifier.weight(1f)
                        )
                        FilledIconButton(
                            onClick = {
                                val text = followUpText.trim()
                                if (text.isNotEmpty()) {
                                    followUpText = ""
                                    onFollowUp(runId, text)
                                }
                            },
                            enabled = !sending && followUpText.isNotBlank(),
                            modifier = Modifier.size(36.dp),
                            colors = IconButtonDefaults.filledIconButtonColors(
                                containerColor = PhasorColors.M3Primary,
                                contentColor = Color.White
                            )
                        ) {
                            Icon(Icons.AutoMirrored.Rounded.Send, contentDescription = "追问", modifier = Modifier.size(16.dp))
                        }
                    }
                }
            }
        }
    }
}

@OptIn(ExperimentalMaterial3Api::class)
@Composable
private fun WorkbenchAndControlSheet(
    mode: WorkbenchSheetMode,
    onChangeMode: (WorkbenchSheetMode) -> Unit,
    onDismiss: () -> Unit,
    task: TaskItem,
    rootTaskId: String,
    agents: List<AgentDetection>,
    nodes: List<EventNode>,
    diff: DiffResponse?,
    approvals: List<ApprovalRequest>,
    questions: List<UserQuestionRequest>,
    autoSubmitVoice: Boolean = false,
    onToggleAutoSubmitVoice: (Boolean) -> Unit = {},
    onUpdateTaskSettings: (agentId: String?, model: String?, executionMode: String?) -> Unit,
    onResolveApproval: (String, String, String?) -> Unit,
    onAnswerQuestion: (String, Map<String, List<String>>, Boolean) -> Unit,
    onCreateSubTopic: (title: String, agentId: String, worktreeMode: String, initialPrompt: String) -> Unit
) {
    val availableAgents = remember(agents) {
        agents.filter { it.available }.ifEmpty {
            listOf(
                AgentDetection("antigravity", "Antigravity", true),
                AgentDetection("claude", "Claude Code", true),
                AgentDetection("codex", "Codex", true),
                AgentDetection("gemini", "Gemini", true)
            )
        }
    }
    val currentAgent = remember(availableAgents, task.activeAgentId) {
        availableAgents.firstOrNull { it.id == task.activeAgentId }
    }

    ModalBottomSheet(
        onDismissRequest = onDismiss,
        containerColor = PhasorColors.CardWhite,
        shape = RoundedCornerShape(topStart = 28.dp, topEnd = 28.dp)
    ) {
        Column(
            modifier = Modifier
                .fillMaxWidth()
                .heightIn(min = 340.dp, max = 660.dp)
                .navigationBarsPadding()
                .imePadding()
                .padding(horizontal = 18.dp)
                .padding(bottom = 18.dp),
            verticalArrangement = Arrangement.spacedBy(14.dp)
        ) {
            if (mode != WorkbenchSheetMode.CONTROL) {
                Row(
                    verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.spacedBy(8.dp)
                ) {
                    IconButton(
                        onClick = { onChangeMode(WorkbenchSheetMode.CONTROL) },
                        modifier = Modifier.size(34.dp)
                    ) {
                        Icon(Icons.AutoMirrored.Rounded.ArrowBack, contentDescription = "返回面板")
                    }
                    Text(
                        text = when (mode) {
                            WorkbenchSheetMode.APPROVALS -> "审批与提问"
                            WorkbenchSheetMode.DIFF -> "代码变更 Diff"
                            WorkbenchSheetMode.TRACE -> "完整过程树 (${nodes.size})"
                            WorkbenchSheetMode.NEW_SUBTOPIC -> "新建协作子主题"
                            WorkbenchSheetMode.CONTROL -> ""
                        },
                        style = MaterialTheme.typography.titleMedium,
                        modifier = Modifier.weight(1f)
                    )
                    IconButton(onClick = onDismiss, modifier = Modifier.size(34.dp)) {
                        Icon(Icons.Rounded.Close, contentDescription = "关闭")
                    }
                }
                HorizontalDivider(color = PhasorColors.HairlineBorder)
            }

            when (mode) {
                WorkbenchSheetMode.CONTROL -> {
                    Column(
                        modifier = Modifier.verticalScroll(rememberScrollState()),
                        verticalArrangement = Arrangement.spacedBy(16.dp)
                    ) {
                        Text("工作台与执行控制", style = MaterialTheme.typography.titleMedium)

                        // 4 Material 3 Tonal Workbench Tiles
                        Row(
                            modifier = Modifier.fillMaxWidth(),
                            horizontalArrangement = Arrangement.spacedBy(10.dp)
                        ) {
                            WorkbenchTile(
                                title = "审批 (${approvals.size + questions.size})",
                                icon = Icons.Rounded.VerifiedUser,
                                accent = PhasorColors.Amber,
                                bg = PhasorColors.AmberSoft,
                                modifier = Modifier.weight(1f),
                                onClick = { onChangeMode(WorkbenchSheetMode.APPROVALS) }
                            )
                            WorkbenchTile(
                                title = "Diff (${diff?.changedFiles?.size ?: 0})",
                                icon = Icons.Rounded.Code,
                                accent = PhasorColors.Emerald,
                                bg = PhasorColors.EmeraldSoft,
                                modifier = Modifier.weight(1f),
                                onClick = { onChangeMode(WorkbenchSheetMode.DIFF) }
                            )
                            WorkbenchTile(
                                title = "过程树",
                                icon = Icons.Rounded.Timeline,
                                accent = PhasorColors.M3Primary,
                                bg = PhasorColors.M3SurfaceContainer,
                                modifier = Modifier.weight(1f),
                                onClick = { onChangeMode(WorkbenchSheetMode.TRACE) }
                            )
                            WorkbenchTile(
                                title = "+ 协作",
                                icon = Icons.Rounded.AccountTree,
                                accent = PhasorColors.Violet,
                                bg = PhasorColors.VioletSoft,
                                modifier = Modifier.weight(1f),
                                onClick = { onChangeMode(WorkbenchSheetMode.NEW_SUBTOPIC) }
                            )
                        }

                        // Switch Agent (with real official brand icons)
                        Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
                            Text("切换主力 Agent", style = MaterialTheme.typography.labelMedium, color = PhasorColors.InkSecondary)
                            LazyRow(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                                items(availableAgents, key = { it.id }) { agent ->
                                    val active = agent.id == task.activeAgentId
                                    Surface(
                                        onClick = {
                                            if (!active) {
                                                onUpdateTaskSettings(agent.id, agent.defaultModel, null)
                                            }
                                        },
                                        color = if (active) PhasorColors.M3PrimaryContainer else PhasorColors.M3SurfaceContainer,
                                        shape = RoundedCornerShape(14.dp),
                                        border = BorderStroke(
                                            1.dp,
                                            if (active) PhasorColors.M3Primary else PhasorColors.M3OutlineSoft
                                        )
                                    ) {
                                        Row(
                                            verticalAlignment = Alignment.CenterVertically,
                                            horizontalArrangement = Arrangement.spacedBy(7.dp),
                                            modifier = Modifier.padding(horizontal = 11.dp, vertical = 8.dp)
                                        ) {
                                            AgentBrandIcon(agentId = agent.id, size = 16.dp)
                                            Text(
                                                text = agentDisplayName(agent.id),
                                                style = MaterialTheme.typography.labelMedium,
                                                color = if (active) PhasorColors.M3OnPrimaryContainer else PhasorColors.InkPrimary
                                            )
                                        }
                                    }
                                }
                            }
                        }

                        // Switch Model (with real model brand icons)
                        val models = currentAgent?.models.orEmpty()
                        if (models.isNotEmpty()) {
                            Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
                                Text("切换模型", style = MaterialTheme.typography.labelMedium, color = PhasorColors.InkSecondary)
                                LazyRow(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                                    items(models, key = { it.id }) { opt ->
                                        val active = (task.activeModel ?: currentAgent?.defaultModel) == opt.id
                                        Surface(
                                            onClick = { onUpdateTaskSettings(null, opt.id, null) },
                                            color = if (active) PhasorColors.M3SecondaryContainer else PhasorColors.PorcelainCanvas,
                                            shape = RoundedCornerShape(14.dp),
                                            border = BorderStroke(
                                                1.dp,
                                                if (active) PhasorColors.M3Primary else PhasorColors.M3OutlineSoft
                                            )
                                        ) {
                                            Row(
                                                verticalAlignment = Alignment.CenterVertically,
                                                horizontalArrangement = Arrangement.spacedBy(6.dp),
                                                modifier = Modifier.padding(horizontal = 10.dp, vertical = 8.dp)
                                            ) {
                                                ModelBrandIcon(
                                                    modelName = opt.id,
                                                    fallbackAgentId = task.activeAgentId,
                                                    size = 13.dp
                                                )
                                                Text(
                                                    text = opt.label.ifBlank { shortModelLabel(opt.id) },
                                                    style = MaterialTheme.typography.labelMedium,
                                                    color = PhasorColors.InkPrimary
                                                )
                                            }
                                        }
                                    }
                                }
                            }
                        }

                        // Execution Mode Selector
                        Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
                            Text("执行权限模式", style = MaterialTheme.typography.labelMedium, color = PhasorColors.InkSecondary)
                            val modes = listOf(
                                "plan" to "规划只读",
                                "accept-edits" to "命令需审批",
                                "full-auto" to "全自动执行"
                            )
                            Row(
                                modifier = Modifier.fillMaxWidth(),
                                horizontalArrangement = Arrangement.spacedBy(8.dp)
                            ) {
                                modes.forEach { (key, label) ->
                                    val active = task.executionMode == key
                                    Surface(
                                        onClick = { onUpdateTaskSettings(null, null, key) },
                                        color = if (active) PhasorColors.M3PrimaryContainer else PhasorColors.PorcelainCanvas,
                                        shape = RoundedCornerShape(14.dp),
                                        border = BorderStroke(
                                            1.dp,
                                            if (active) PhasorColors.M3Primary else PhasorColors.M3OutlineSoft
                                        ),
                                        modifier = Modifier.weight(1f)
                                    ) {
                                        Box(
                                            contentAlignment = Alignment.Center,
                                            modifier = Modifier.padding(vertical = 10.dp)
                                        ) {
                                            Text(
                                                text = label,
                                                style = MaterialTheme.typography.labelMedium,
                                                color = if (active) PhasorColors.M3OnPrimaryContainer else PhasorColors.InkSecondary
                                            )
                                        }
                                    }
                                }
                            }
                        }
                        // Voice Auto-Send Quick Toggle
                        Surface(
                            color = PhasorColors.PorcelainCanvas,
                            shape = RoundedCornerShape(14.dp),
                            modifier = Modifier.fillMaxWidth()
                        ) {
                            Row(
                                modifier = Modifier
                                    .fillMaxWidth()
                                    .padding(horizontal = 12.dp, vertical = 8.dp),
                                verticalAlignment = Alignment.CenterVertically,
                                horizontalArrangement = Arrangement.SpaceBetween
                            ) {
                                Row(
                                    verticalAlignment = Alignment.CenterVertically,
                                    horizontalArrangement = Arrangement.spacedBy(8.dp)
                                ) {
                                    Icon(
                                        Icons.Rounded.Mic,
                                        contentDescription = null,
                                        tint = PhasorColors.M3Primary,
                                        modifier = Modifier.size(18.dp)
                                    )
                                    Column {
                                        Text("语音说完自动发送", style = MaterialTheme.typography.labelMedium)
                                        Text(
                                            "关闭时默认先填入输入框供微调",
                                            style = MaterialTheme.typography.bodySmall,
                                            color = PhasorColors.InkMuted
                                        )
                                    }
                                }
                                Switch(
                                    checked = autoSubmitVoice,
                                    onCheckedChange = onToggleAutoSubmitVoice
                                )
                            }
                        }
                    }
                }

                WorkbenchSheetMode.APPROVALS -> {
                    Box(modifier = Modifier.weight(1f)) {
                        ApprovalsInboxScreen(
                            approvals = approvals,
                            questions = questions,
                            onResolveApproval = onResolveApproval,
                            onAnswerQuestion = onAnswerQuestion
                        )
                    }
                }

                WorkbenchSheetMode.DIFF -> {
                    Box(modifier = Modifier.weight(1f)) {
                        DiffViewerPane(diff = diff)
                    }
                }

                WorkbenchSheetMode.TRACE -> {
                    LazyColumn(
                        modifier = Modifier.weight(1f),
                        verticalArrangement = Arrangement.spacedBy(8.dp)
                    ) {
                        items(nodes, key = { it.id }) { node ->
                            TraceRowCard(node = node)
                        }
                    }
                }

                WorkbenchSheetMode.NEW_SUBTOPIC -> {
                    var subTitle by remember { mutableStateOf("") }
                    var subPrompt by remember { mutableStateOf("") }
                    var subAgent by remember { mutableStateOf(task.activeAgentId) }
                    var isolatedWorktree by remember { mutableStateOf(false) }

                    Column(
                        modifier = Modifier.verticalScroll(rememberScrollState()),
                        verticalArrangement = Arrangement.spacedBy(12.dp)
                    ) {
                        OutlinedTextField(
                            value = subTitle,
                            onValueChange = { subTitle = it },
                            label = { Text("子主题名称") },
                            placeholder = { Text("例如：前端样式审查 / 补齐单元测试") },
                            singleLine = true,
                            shape = RoundedCornerShape(14.dp),
                            modifier = Modifier.fillMaxWidth()
                        )

                        LazyRow(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                            items(availableAgents, key = { it.id }) { agent ->
                                val active = subAgent == agent.id
                                Surface(
                                    onClick = { subAgent = agent.id },
                                    color = if (active) PhasorColors.M3PrimaryContainer else PhasorColors.M3SurfaceContainer,
                                    shape = RoundedCornerShape(14.dp)
                                ) {
                                    Row(
                                        verticalAlignment = Alignment.CenterVertically,
                                        horizontalArrangement = Arrangement.spacedBy(6.dp),
                                        modifier = Modifier.padding(horizontal = 10.dp, vertical = 8.dp)
                                    ) {
                                        AgentBrandIcon(agentId = agent.id, size = 16.dp)
                                        Text(agentDisplayName(agent.id), style = MaterialTheme.typography.labelMedium)
                                    }
                                }
                            }
                        }

                        OutlinedTextField(
                            value = subPrompt,
                            onValueChange = { subPrompt = it },
                            label = { Text("委派任务说明（可选）") },
                            minLines = 2,
                            maxLines = 4,
                            shape = RoundedCornerShape(14.dp),
                            modifier = Modifier.fillMaxWidth()
                        )

                        Row(
                            modifier = Modifier.fillMaxWidth(),
                            verticalAlignment = Alignment.CenterVertically,
                            horizontalArrangement = Arrangement.SpaceBetween
                        ) {
                            Column(modifier = Modifier.weight(1f)) {
                                Text("独立 Git Worktree 分支", style = MaterialTheme.typography.bodyMedium)
                                Text("关闭则与父任务共享当前工作目录", style = MaterialTheme.typography.bodySmall)
                            }
                            Switch(checked = isolatedWorktree, onCheckedChange = { isolatedWorktree = it })
                        }

                        Button(
                            onClick = {
                                onCreateSubTopic(
                                    subTitle,
                                    subAgent,
                                    if (isolatedWorktree) "isolated_worktree" else "shared_parent",
                                    subPrompt
                                )
                            },
                            enabled = subTitle.isNotBlank() || subPrompt.isNotBlank(),
                            shape = RoundedCornerShape(16.dp),
                            modifier = Modifier
                                .fillMaxWidth()
                                .height(48.dp)
                        ) {
                            Icon(Icons.Rounded.Hub, contentDescription = null, modifier = Modifier.size(18.dp))
                            Spacer(Modifier.width(6.dp))
                            Text("启动协作子主题")
                        }
                    }
                }
            }
        }
    }
}

@Composable
private fun WorkbenchTile(
    title: String,
    icon: ImageVector,
    accent: Color,
    bg: Color,
    modifier: Modifier = Modifier,
    onClick: () -> Unit
) {
    Surface(
        onClick = onClick,
        color = bg,
        shape = RoundedCornerShape(18.dp),
        modifier = modifier
    ) {
        Column(
            horizontalAlignment = Alignment.CenterHorizontally,
            verticalArrangement = Arrangement.spacedBy(6.dp),
            modifier = Modifier.padding(vertical = 12.dp, horizontal = 6.dp)
        ) {
            Icon(icon, contentDescription = null, tint = accent, modifier = Modifier.size(20.dp))
            Text(
                text = title,
                style = MaterialTheme.typography.labelMedium,
                color = PhasorColors.InkPrimary,
                maxLines = 1,
                overflow = TextOverflow.Ellipsis,
                fontSize = 11.5.sp
            )
        }
    }
}

@Composable
private fun TraceRowCard(node: EventNode) {
    val kind = remember(node) { classifyTraceKind(node) }
    Surface(
        color = PhasorColors.PorcelainCanvas,
        shape = RoundedCornerShape(16.dp),
        border = BorderStroke(1.dp, PhasorColors.M3OutlineSoft),
        modifier = Modifier.fillMaxWidth()
    ) {
        Row(
            verticalAlignment = Alignment.Top,
            horizontalArrangement = Arrangement.spacedBy(10.dp),
            modifier = Modifier.padding(12.dp)
        ) {
            ProcessTraceIcon(kind = kind, containerSize = 28.dp)
            Column(
                modifier = Modifier.weight(1f),
                verticalArrangement = Arrangement.spacedBy(4.dp)
            ) {
                Row(
                    modifier = Modifier.fillMaxWidth(),
                    horizontalArrangement = Arrangement.SpaceBetween,
                    verticalAlignment = Alignment.CenterVertically
                ) {
                    Text(
                        text = node.title.ifBlank { node.type.uppercase() },
                        style = MaterialTheme.typography.labelMedium,
                        maxLines = 1,
                        overflow = TextOverflow.Ellipsis,
                        modifier = Modifier.weight(1f)
                    )
                    if (node.agentId.isNotBlank()) {
                        Row(
                            verticalAlignment = Alignment.CenterVertically,
                            horizontalArrangement = Arrangement.spacedBy(4.dp)
                        ) {
                            AgentBrandIcon(agentId = node.agentId, size = 12.dp)
                            Text(
                                text = agentDisplayName(node.agentId),
                                style = MaterialTheme.typography.labelSmall,
                                color = PhasorColors.InkMuted
                            )
                        }
                    }
                }
                if (node.content.isNotBlank()) {
                    Text(
                        text = node.content.take(360),
                        style = MaterialTheme.typography.bodySmall,
                        maxLines = 4,
                        overflow = TextOverflow.Ellipsis
                    )
                }
            }
        }
    }
}

@Composable
private fun DiffViewerPane(diff: DiffResponse?) {
    StructuredDiffViewer(diff = diff)
}

@Composable
fun InlineApprovalCard(
    approval: ApprovalRequest,
    onResolve: (decision: String, optionId: String?) -> Unit
) {
    val haptics = LocalHapticFeedback.current
    Surface(
        color = PhasorColors.AmberSoft,
        shape = RoundedCornerShape(20.dp),
        border = BorderStroke(1.dp, PhasorColors.Amber.copy(alpha = 0.35f)),
        modifier = Modifier
            .fillMaxWidth()
            .padding(horizontal = 12.dp, vertical = 6.dp)
    ) {
        Column(modifier = Modifier.padding(14.dp), verticalArrangement = Arrangement.spacedBy(10.dp)) {
            Row(
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.spacedBy(8.dp)
            ) {
                ProcessTraceIcon(kind = ProcessTraceKind.APPROVAL, containerSize = 28.dp)
                Column(modifier = Modifier.weight(1f)) {
                    Text(
                        text = "待审批 · ${approval.title}",
                        style = MaterialTheme.typography.titleMedium,
                        color = PhasorColors.InkPrimary
                    )
                    if (!approval.toolName.isNullOrBlank()) {
                        Text(
                            text = approval.toolName,
                            style = MaterialTheme.typography.labelSmall,
                            color = PhasorColors.Amber
                        )
                    }
                }
            }
            if (approval.description.isNotBlank()) {
                Text(approval.description, style = MaterialTheme.typography.bodySmall)
            }

            if (approval.options.isNotEmpty()) {
                LazyRow(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                    items(approval.options) { opt ->
                        val resolvedOptId = opt.optionId.ifBlank { opt.id }.takeIf { it.isNotBlank() }
                        val kindLower = opt.kind.lowercase()
                        val decision = when {
                            kindLower.contains("reject") || kindLower.contains("deny") -> "reject"
                            kindLower.contains("always") -> "allow_always"
                            else -> "allow_once"
                        }
                        if (decision == "reject") {
                            OutlinedButton(
                                onClick = {
                                    haptics.performHapticFeedback(HapticFeedbackType.LongPress)
                                    onResolve(decision, resolvedOptId)
                                },
                                shape = RoundedCornerShape(999.dp)
                            ) {
                                Text(opt.label.ifBlank { "拒绝" })
                            }
                        } else {
                            Button(
                                onClick = {
                                    haptics.performHapticFeedback(HapticFeedbackType.LongPress)
                                    onResolve(decision, resolvedOptId)
                                },
                                shape = RoundedCornerShape(999.dp)
                            ) {
                                Text(opt.label.ifBlank { "允许" })
                            }
                        }
                    }
                }
            } else {
                Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                    OutlinedButton(
                        onClick = {
                            haptics.performHapticFeedback(HapticFeedbackType.LongPress)
                            onResolve("reject", null)
                        },
                        shape = RoundedCornerShape(999.dp)
                    ) {
                        Icon(Icons.Rounded.Close, contentDescription = null, modifier = Modifier.size(15.dp))
                        Spacer(Modifier.width(4.dp))
                        Text("拒绝")
                    }
                    FilledTonalButton(
                        onClick = {
                            haptics.performHapticFeedback(HapticFeedbackType.LongPress)
                            onResolve("allow_always", null)
                        },
                        shape = RoundedCornerShape(999.dp)
                    ) {
                        Text("始终允许")
                    }
                    Button(
                        onClick = {
                            haptics.performHapticFeedback(HapticFeedbackType.LongPress)
                            onResolve("allow_once", null)
                        },
                        shape = RoundedCornerShape(999.dp)
                    ) {
                        Icon(Icons.Rounded.Check, contentDescription = null, modifier = Modifier.size(15.dp))
                        Spacer(Modifier.width(4.dp))
                        Text("允许")
                    }
                }
            }
        }
    }
}

@Composable
fun InlineQuestionCard(
    request: UserQuestionRequest,
    onSubmit: (Map<String, List<String>>, Boolean) -> Unit
) {
    if (request.questions.isEmpty()) return
    val haptics = LocalHapticFeedback.current

    val selectedByKey = remember(request.id) {
        mutableStateMapOf<String, Set<String>>().apply {
            request.questions.forEachIndexed { idx, q ->
                val qKey = q.id?.takeIf { it.isNotBlank() } ?: q.question.ifBlank { "q_$idx" }
                val rec = q.options.filter { it.recommended }.map { it.label }
                put(
                    qKey,
                    if (q.multiSelect) rec.toSet() else rec.firstOrNull()?.let { setOf(it) } ?: emptySet()
                )
            }
        }
    }
    val customByKey = remember(request.id) {
        mutableStateMapOf<String, String>()
    }

    val hasValidAnswers = request.questions.withIndex().all { (idx, q) ->
        val qKey = q.id?.takeIf { it.isNotBlank() } ?: q.question.ifBlank { "q_$idx" }
        val sel = selectedByKey[qKey].orEmpty()
        val custom = customByKey[qKey].orEmpty()
        sel.isNotEmpty() || custom.isNotBlank()
    }

    Surface(
        color = PhasorColors.M3SurfaceContainer,
        shape = RoundedCornerShape(20.dp),
        border = BorderStroke(1.dp, PhasorColors.M3Primary.copy(alpha = 0.25f)),
        modifier = Modifier
            .fillMaxWidth()
            .padding(horizontal = 12.dp, vertical = 6.dp)
    ) {
        Column(modifier = Modifier.padding(14.dp), verticalArrangement = Arrangement.spacedBy(12.dp)) {
            if (request.title.isNotBlank() && request.questions.size > 1) {
                Text(
                    text = "${request.title}（共 ${request.questions.size} 题）",
                    style = MaterialTheme.typography.labelMedium,
                    color = PhasorColors.M3Primary
                )
            }

            request.questions.forEachIndexed { idx, item ->
                val qKey = item.id?.takeIf { it.isNotBlank() } ?: item.question.ifBlank { "q_$idx" }
                val currentSelected = selectedByKey[qKey].orEmpty()
                val currentCustom = customByKey[qKey].orEmpty()

                Column(verticalArrangement = Arrangement.spacedBy(6.dp)) {
                    if (!item.header.isNullOrBlank()) {
                        Text(
                            text = item.header,
                            style = MaterialTheme.typography.labelSmall,
                            color = PhasorColors.M3Primary
                        )
                    }
                    Text(
                        text = if (request.questions.size > 1) "${idx + 1}. ${item.question}" else item.question,
                        style = MaterialTheme.typography.titleMedium
                    )

                    item.options.forEach { opt ->
                        val isChecked = currentSelected.contains(opt.label)
                        FilterChip(
                            selected = isChecked,
                            onClick = {
                                haptics.performHapticFeedback(HapticFeedbackType.TextHandleMove)
                                selectedByKey[qKey] = if (item.multiSelect) {
                                    if (isChecked) currentSelected - opt.label else currentSelected + opt.label
                                } else {
                                    setOf(opt.label)
                                }
                            },
                            shape = RoundedCornerShape(999.dp),
                            label = {
                                Column(modifier = Modifier.padding(vertical = 2.dp)) {
                                    Text(if (opt.recommended) "${opt.label}（推荐）" else opt.label)
                                    if (!opt.description.isNullOrBlank()) {
                                        Text(
                                            text = opt.description,
                                            style = MaterialTheme.typography.bodySmall,
                                            fontSize = 11.sp,
                                            color = PhasorColors.InkMuted
                                        )
                                    }
                                }
                            }
                        )
                    }

                    OutlinedTextField(
                        value = currentCustom,
                        onValueChange = { customByKey[qKey] = it },
                        placeholder = { Text("或输入其他自定义回答...") },
                        singleLine = true,
                        shape = RoundedCornerShape(14.dp),
                        modifier = Modifier.fillMaxWidth()
                    )
                }

                if (idx < request.questions.lastIndex) {
                    HorizontalDivider(color = PhasorColors.HairlineBorder)
                }
            }

            Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                TextButton(onClick = { onSubmit(emptyMap(), true) }) {
                    Text("取消")
                }
                Button(
                    onClick = {
                        haptics.performHapticFeedback(HapticFeedbackType.LongPress)
                        val payload = buildMap<String, List<String>> {
                            request.questions.forEachIndexed { idx, item ->
                                val qKey = item.id?.takeIf { it.isNotBlank() } ?: item.question.ifBlank { "q_$idx" }
                                val answersForItem = buildList {
                                    addAll(selectedByKey[qKey].orEmpty())
                                    val custom = customByKey[qKey]?.trim().orEmpty()
                                    if (custom.isNotEmpty()) add(custom)
                                }
                                put(qKey, answersForItem)
                            }
                        }
                        onSubmit(payload, false)
                    },
                    enabled = hasValidAnswers,
                    shape = RoundedCornerShape(999.dp)
                ) {
                    Text("提交回答")
                }
            }
        }
    }
}
