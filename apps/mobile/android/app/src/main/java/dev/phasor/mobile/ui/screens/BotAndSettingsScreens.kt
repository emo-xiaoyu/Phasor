package dev.phasor.mobile.ui.screens

import android.Manifest
import android.content.pm.PackageManager
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.lazy.rememberLazyListState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.filled.Send
import androidx.compose.material.icons.filled.Add
import androidx.compose.material.icons.filled.CheckCircle
import androidx.compose.material.icons.filled.Computer
import androidx.compose.material.icons.filled.Delete
import androidx.compose.material.icons.filled.Fingerprint
import androidx.compose.material.icons.filled.Stop
import androidx.compose.material.icons.rounded.ChevronRight
import androidx.compose.material.icons.rounded.Extension
import androidx.compose.material.icons.rounded.Mic
import androidx.compose.material.icons.rounded.MicOff
import androidx.compose.material.icons.rounded.SystemUpdate
import androidx.compose.material.icons.rounded.VolumeOff
import androidx.compose.material.icons.rounded.VolumeUp
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.core.content.ContextCompat
import dev.phasor.mobile.BuildConfig
import dev.phasor.mobile.data.AppUpdateInfo
import dev.phasor.mobile.data.VoiceUiState
import dev.phasor.mobile.model.*
import dev.phasor.mobile.ui.components.PhasorMarkdownText
import dev.phasor.mobile.ui.theme.PhasorColors

@Composable
fun ApprovalsInboxScreen(
    approvals: List<ApprovalRequest>,
    questions: List<UserQuestionRequest>,
    onResolveApproval: (String, String, String?) -> Unit,
    onAnswerQuestion: (String, Map<String, List<String>>, Boolean) -> Unit
) {
    Column(
        modifier = Modifier
            .fillMaxSize()
            .background(PhasorColors.PorcelainCanvas)
            .padding(horizontal = 16.dp)
    ) {
        Text(
            text = "待处理审批与提问",
            style = MaterialTheme.typography.titleLarge,
            modifier = Modifier.padding(top = 12.dp, bottom = 10.dp)
        )

        if (approvals.isEmpty() && questions.isEmpty()) {
            Box(modifier = Modifier.fillMaxSize(), contentAlignment = Alignment.Center) {
                Text("当前没有等待确认的权限审批或提问", style = MaterialTheme.typography.bodySmall)
            }
        } else {
            LazyColumn(
                verticalArrangement = Arrangement.spacedBy(8.dp),
                contentPadding = PaddingValues(bottom = 24.dp)
            ) {
                items(approvals, key = { it.id }) { req ->
                    InlineApprovalCard(
                        approval = req,
                        onResolve = { decision, optionId -> onResolveApproval(req.id, decision, optionId) }
                    )
                }
                items(questions, key = { it.id }) { q ->
                    InlineQuestionCard(
                        request = q,
                        onSubmit = { answers, cancelled -> onAnswerQuestion(q.id, answers, cancelled) }
                    )
                }
            }
        }
    }
}

@Composable
fun BotScreen(
    botState: BotStateSnapshot,
    sending: Boolean,
    autoSubmitVoice: Boolean = false,
    voiceState: VoiceUiState = VoiceUiState(),
    onSend: (String) -> Unit,
    onCancel: () -> Unit,
    onToggleVoice: ((String) -> Unit) -> Unit = {},
    onStopVoice: () -> Unit = {},
    onToggleSpeak: (String, String) -> Unit = { _, _ -> }
) {
    val context = LocalContext.current
    var draft by remember { mutableStateOf("") }
    val listState = rememberLazyListState()

    val handleVoiceTranscript: (String) -> Unit = { spoken ->
        val clean = spoken.trim()
        if (clean.isNotEmpty()) {
            if (autoSubmitVoice && !botState.status.busy && !sending) {
                onSend(clean)
            } else {
                draft = if (draft.isBlank()) clean else "$draft $clean"
            }
        }
    }

    val micPermissionLauncher = rememberLauncherForActivityResult(
        contract = ActivityResultContracts.RequestPermission()
    ) { granted ->
        if (granted) {
            onToggleVoice(handleVoiceTranscript)
        }
    }

    val triggerVoice = {
        if (voiceState.listening) {
            onStopVoice()
        } else {
            val granted = ContextCompat.checkSelfPermission(
                context,
                Manifest.permission.RECORD_AUDIO
            ) == PackageManager.PERMISSION_GRANTED
            if (granted) {
                onToggleVoice(handleVoiceTranscript)
            } else {
                micPermissionLauncher.launch(Manifest.permission.RECORD_AUDIO)
            }
        }
    }

    LaunchedEffect(botState.messages.size) {
        if (botState.messages.isNotEmpty()) {
            listState.animateScrollToItem(botState.messages.lastIndex)
        }
    }

    Column(
        modifier = Modifier
            .fillMaxSize()
            .background(PhasorColors.PorcelainCanvas)
    ) {
        Text(
            text = "Phasor Bot 个人助手",
            style = MaterialTheme.typography.titleLarge,
            modifier = Modifier.padding(horizontal = 16.dp, vertical = 12.dp)
        )

        LazyColumn(
            state = listState,
            modifier = Modifier
                .weight(1f)
                .padding(horizontal = 14.dp),
            verticalArrangement = Arrangement.spacedBy(10.dp),
            contentPadding = PaddingValues(bottom = 12.dp)
        ) {
            items(botState.messages, key = { it.id }) { msg ->
                val isUser = msg.role == "user"
                val isSpeaking = voiceState.speakingMessageId == msg.id
                Row(
                    modifier = Modifier.fillMaxWidth(),
                    horizontalArrangement = if (isUser) Arrangement.End else Arrangement.Start,
                    verticalAlignment = Alignment.Bottom
                ) {
                    Surface(
                        color = if (isUser) PhasorColors.M3Primary else PhasorColors.CardWhite,
                        shape = RoundedCornerShape(16.dp),
                        border = if (isUser) null else BorderStroke(1.dp, PhasorColors.HairlineBorder),
                        modifier = Modifier.widthIn(max = 320.dp)
                    ) {
                        Column(modifier = Modifier.padding(12.dp)) {
                            if (isUser) {
                                Text(
                                    text = msg.content,
                                    color = Color.White,
                                    style = MaterialTheme.typography.bodyMedium
                                )
                            } else {
                                PhasorMarkdownText(
                                    content = msg.content,
                                    textColor = PhasorColors.InkPrimary
                                )
                            }
                            if (!isUser && msg.content.isNotBlank()) {
                                Row(
                                    modifier = Modifier
                                        .fillMaxWidth()
                                        .padding(top = 6.dp),
                                    horizontalArrangement = Arrangement.End
                                ) {
                                    Surface(
                                        onClick = { onToggleSpeak(msg.id, msg.content) },
                                        color = if (isSpeaking) PhasorColors.SkySoft else PhasorColors.M3SurfaceContainer,
                                        shape = RoundedCornerShape(999.dp)
                                    ) {
                                        Row(
                                            modifier = Modifier.padding(horizontal = 8.dp, vertical = 3.dp),
                                            verticalAlignment = Alignment.CenterVertically,
                                            horizontalArrangement = Arrangement.spacedBy(4.dp)
                                        ) {
                                            Icon(
                                                imageVector = if (isSpeaking) Icons.Rounded.VolumeOff else Icons.Rounded.VolumeUp,
                                                contentDescription = if (isSpeaking) "停止朗读" else "朗读回复",
                                                tint = if (isSpeaking) PhasorColors.SkyAccent else PhasorColors.InkSecondary,
                                                modifier = Modifier.size(13.dp)
                                            )
                                            Text(
                                                text = if (isSpeaking) "停止" else "朗读",
                                                style = MaterialTheme.typography.labelSmall,
                                                color = if (isSpeaking) PhasorColors.SkyAccent else PhasorColors.InkSecondary,
                                                fontSize = 11.sp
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

        val showVoiceBanner = voiceState.listening ||
            voiceState.transcribing ||
            !voiceState.toast.isNullOrBlank() ||
            !voiceState.error.isNullOrBlank()

        if (showVoiceBanner) {
            Surface(
                color = when {
                    !voiceState.error.isNullOrBlank() -> PhasorColors.RoseSoft
                    voiceState.listening -> PhasorColors.RoseSoft
                    else -> PhasorColors.CardWhite
                },
                shape = RoundedCornerShape(14.dp),
                border = BorderStroke(
                    1.dp,
                    if (voiceState.listening || !voiceState.error.isNullOrBlank()) {
                        PhasorColors.Rose.copy(alpha = 0.35f)
                    } else {
                        PhasorColors.HairlineBorder
                    }
                ),
                modifier = Modifier
                    .fillMaxWidth()
                    .padding(horizontal = 12.dp, vertical = 6.dp)
            ) {
                Row(
                    modifier = Modifier
                        .fillMaxWidth()
                        .padding(horizontal = 12.dp, vertical = 8.dp),
                    verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.spacedBy(8.dp)
                ) {
                    Icon(
                        imageVector = if (voiceState.listening) Icons.Rounded.Mic else Icons.Rounded.MicOff,
                        contentDescription = null,
                        tint = if (voiceState.listening || !voiceState.error.isNullOrBlank()) {
                            PhasorColors.Rose
                        } else {
                            PhasorColors.M3Primary
                        },
                        modifier = Modifier.size(16.dp)
                    )
                    Text(
                        text = when {
                            !voiceState.error.isNullOrBlank() -> voiceState.error
                            voiceState.listening && voiceState.interimText.isNotBlank() -> voiceState.interimText
                            voiceState.listening -> "正在聆听…说完点右侧停止即可填入输入框"
                            voiceState.transcribing -> "正在识别并校正项目热词…"
                            else -> voiceState.toast.orEmpty()
                        },
                        style = MaterialTheme.typography.bodySmall,
                        color = if (!voiceState.error.isNullOrBlank()) PhasorColors.Rose else PhasorColors.InkPrimary,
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
                                fontWeight = FontWeight.SemiBold,
                                modifier = Modifier.padding(horizontal = 10.dp, vertical = 4.dp)
                            )
                        }
                    }
                }
            }
        }

        Surface(
            color = PhasorColors.CardWhite,
            border = BorderStroke(1.dp, PhasorColors.HairlineBorder)
        ) {
            Row(
                modifier = Modifier
                    .fillMaxWidth()
                    .padding(horizontal = 12.dp, vertical = 10.dp),
                verticalAlignment = Alignment.Bottom,
                horizontalArrangement = Arrangement.spacedBy(8.dp)
            ) {
                Surface(
                    onClick = triggerVoice,
                    color = if (voiceState.listening) PhasorColors.Rose else PhasorColors.M3SurfaceContainer,
                    shape = CircleShape,
                    modifier = Modifier.size(44.dp)
                ) {
                    Box(contentAlignment = Alignment.Center) {
                        Icon(
                            imageVector = if (voiceState.listening) Icons.Rounded.MicOff else Icons.Rounded.Mic,
                            contentDescription = if (voiceState.listening) "停止语音输入" else "语音转文字",
                            tint = if (voiceState.listening) Color.White else PhasorColors.InkSecondary,
                            modifier = Modifier.size(20.dp)
                        )
                    }
                }
                OutlinedTextField(
                    value = draft,
                    onValueChange = { draft = it },
                    placeholder = { Text("让桌面端 Bot 巡检、建卡或汇总进度...") },
                    maxLines = 3,
                    shape = RoundedCornerShape(16.dp),
                    modifier = Modifier.weight(1f)
                )
                if (botState.status.busy) {
                    FilledIconButton(
                        onClick = onCancel,
                        colors = IconButtonDefaults.filledIconButtonColors(containerColor = PhasorColors.Rose)
                    ) {
                        Icon(Icons.Default.Stop, contentDescription = "停止")
                    }
                } else {
                    FilledIconButton(
                        onClick = {
                            val text = draft.trim()
                            if (text.isNotEmpty()) {
                                draft = ""
                                onSend(text)
                            }
                        },
                        enabled = !sending && draft.isNotBlank(),
                        colors = IconButtonDefaults.filledIconButtonColors(
                            containerColor = PhasorColors.M3Primary,
                            contentColor = Color.White
                        )
                    ) {
                        Icon(Icons.AutoMirrored.Filled.Send, contentDescription = "发送")
                    }
                }
            }
        }
    }
}

@Composable
fun HostsSettingsScreen(
    hosts: List<DesktopHostProfile>,
    activeHost: DesktopHostProfile?,
    health: HealthResponse?,
    connectionState: ConnectionState,
    biometricLockEnabled: Boolean,
    autoSubmitVoice: Boolean = false,
    installedPluginCount: Int = 0,
    availableUpdate: AppUpdateInfo? = null,
    checkingUpdate: Boolean = false,
    downloadingUpdate: Boolean = false,
    downloadProgress: Float = 0f,
    downloadedReady: Boolean = false,
    updateStatusMessage: String? = null,
    onSelectHost: (DesktopHostProfile) -> Unit,
    onRemoveHost: (String) -> Unit,
    onAddNewHost: () -> Unit,
    onOpenPlugins: () -> Unit = {},
    onToggleBiometric: (Boolean) -> Unit,
    onToggleAutoSubmitVoice: (Boolean) -> Unit = {},
    onCheckUpdates: () -> Unit = {},
    onInstallUpdate: () -> Unit = {}
) {
    LazyColumn(
        modifier = Modifier
            .fillMaxSize()
            .background(PhasorColors.PorcelainCanvas)
            .padding(horizontal = 16.dp),
        contentPadding = PaddingValues(vertical = 12.dp),
        verticalArrangement = Arrangement.spacedBy(12.dp)
    ) {
        item {
            Row(
                modifier = Modifier.fillMaxWidth(),
                horizontalArrangement = Arrangement.SpaceBetween,
                verticalAlignment = Alignment.CenterVertically
            ) {
                Text("桌面主机与安全", style = MaterialTheme.typography.titleLarge)
                FilledTonalButton(onClick = onAddNewHost) {
                    Icon(Icons.Default.Add, contentDescription = null, modifier = Modifier.size(16.dp))
                    Spacer(Modifier.width(4.dp))
                    Text("添加主机")
                }
            }
        }

        if (activeHost != null) {
            item {
                Surface(
                    color = PhasorColors.CardWhite,
                    shape = RoundedCornerShape(18.dp),
                    border = BorderStroke(1.dp, PhasorColors.HairlineBorder),
                    modifier = Modifier.fillMaxWidth()
                ) {
                    Column(
                        modifier = Modifier.padding(14.dp),
                        verticalArrangement = Arrangement.spacedBy(4.dp)
                    ) {
                        Text("当前连接的桌面端", style = MaterialTheme.typography.labelSmall, color = PhasorColors.InkMuted)
                        Text(activeHost.name, style = MaterialTheme.typography.titleMedium)
                        Text(activeHost.baseUrl, style = MaterialTheme.typography.labelSmall, color = PhasorColors.SkyAccent)
                        Text(
                            text = "状态：${connectionState.name} · 活跃任务数：${health?.activeRunsCount ?: 0}",
                            style = MaterialTheme.typography.bodySmall
                        )
                    }
                }
            }

            item {
                Surface(
                    onClick = onOpenPlugins,
                    color = PhasorColors.CardWhite,
                    shape = RoundedCornerShape(18.dp),
                    border = BorderStroke(1.dp, PhasorColors.M3Primary.copy(alpha = 0.28f)),
                    modifier = Modifier.fillMaxWidth()
                ) {
                    Row(
                        modifier = Modifier
                            .fillMaxWidth()
                            .padding(horizontal = 14.dp, vertical = 12.dp),
                        verticalAlignment = Alignment.CenterVertically,
                        horizontalArrangement = Arrangement.SpaceBetween
                    ) {
                        Row(
                            modifier = Modifier.weight(1f),
                            verticalAlignment = Alignment.CenterVertically,
                            horizontalArrangement = Arrangement.spacedBy(10.dp)
                        ) {
                            Icon(
                                Icons.Rounded.Extension,
                                contentDescription = null,
                                tint = PhasorColors.M3Primary
                            )
                            Column {
                                Text("桌面端插件市场", fontWeight = FontWeight.SemiBold)
                                Text(
                                    text = "已安装 $installedPluginCount 个插件 · 支持一键安装与任务源同步",
                                    style = MaterialTheme.typography.bodySmall,
                                    color = PhasorColors.InkSecondary
                                )
                            }
                        }
                        Icon(
                            Icons.Rounded.ChevronRight,
                            contentDescription = null,
                            tint = PhasorColors.M3Primary
                        )
                    }
                }
            }
        }

        item {
            Surface(
                color = PhasorColors.CardWhite,
                shape = RoundedCornerShape(18.dp),
                border = BorderStroke(1.dp, PhasorColors.HairlineBorder),
                modifier = Modifier.fillMaxWidth()
            ) {
                Row(
                    modifier = Modifier
                        .fillMaxWidth()
                        .padding(horizontal = 14.dp, vertical = 12.dp),
                    verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.SpaceBetween
                ) {
                    Row(
                        verticalAlignment = Alignment.CenterVertically,
                        horizontalArrangement = Arrangement.spacedBy(10.dp)
                    ) {
                        Icon(Icons.Default.Fingerprint, contentDescription = null, tint = PhasorColors.SkyAccent)
                        Column {
                            Text("生物识别应用锁", fontWeight = FontWeight.SemiBold)
                            Text("切入后台或打开应用时验证指纹/面容", style = MaterialTheme.typography.bodySmall)
                        }
                    }
                    Switch(checked = biometricLockEnabled, onCheckedChange = onToggleBiometric)
                }
            }
        }

        item {
            Surface(
                color = PhasorColors.CardWhite,
                shape = RoundedCornerShape(18.dp),
                border = BorderStroke(1.dp, PhasorColors.HairlineBorder),
                modifier = Modifier.fillMaxWidth()
            ) {
                Row(
                    modifier = Modifier
                        .fillMaxWidth()
                        .padding(horizontal = 14.dp, vertical = 12.dp),
                    verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.SpaceBetween
                ) {
                    Row(
                        modifier = Modifier.weight(1f),
                        verticalAlignment = Alignment.CenterVertically,
                        horizontalArrangement = Arrangement.spacedBy(10.dp)
                    ) {
                        Icon(Icons.Rounded.Mic, contentDescription = null, tint = PhasorColors.M3Primary)
                        Column {
                            Text("语音说完自动发送", fontWeight = FontWeight.SemiBold)
                            Text(
                                text = "关闭时识别结果先填入输入框，方便二次修改",
                                style = MaterialTheme.typography.bodySmall,
                                color = PhasorColors.InkSecondary
                            )
                        }
                    }
                    Switch(checked = autoSubmitVoice, onCheckedChange = onToggleAutoSubmitVoice)
                }
            }
        }

        // App Version & Direct In-App Update Card
        item {
            Surface(
                color = PhasorColors.CardWhite,
                shape = RoundedCornerShape(18.dp),
                border = BorderStroke(
                    1.dp,
                    if (availableUpdate != null) PhasorColors.M3Primary.copy(alpha = 0.35f) else PhasorColors.HairlineBorder
                ),
                modifier = Modifier.fillMaxWidth()
            ) {
                Column(
                    modifier = Modifier.padding(14.dp),
                    verticalArrangement = Arrangement.spacedBy(10.dp)
                ) {
                    Row(
                        modifier = Modifier.fillMaxWidth(),
                        verticalAlignment = Alignment.CenterVertically,
                        horizontalArrangement = Arrangement.SpaceBetween
                    ) {
                        Row(
                            verticalAlignment = Alignment.CenterVertically,
                            horizontalArrangement = Arrangement.spacedBy(10.dp)
                        ) {
                            Icon(
                                Icons.Rounded.SystemUpdate,
                                contentDescription = null,
                                tint = PhasorColors.M3Primary
                            )
                            Column {
                                Text(
                                    text = "应用版本 v${BuildConfig.VERSION_NAME}",
                                    fontWeight = FontWeight.SemiBold
                                )
                                Text(
                                    text = updateStatusMessage ?: if (availableUpdate != null) {
                                        "可更新至 v${availableUpdate.version}"
                                    } else {
                                        "支持应用内一键下载并覆盖升级"
                                    },
                                    style = MaterialTheme.typography.bodySmall,
                                    color = if (availableUpdate != null) PhasorColors.M3Primary else PhasorColors.InkSecondary
                                )
                            }
                        }

                        if (availableUpdate != null) {
                            Button(
                                onClick = onInstallUpdate,
                                enabled = !downloadingUpdate,
                                shape = RoundedCornerShape(999.dp),
                                contentPadding = PaddingValues(horizontal = 14.dp, vertical = 6.dp)
                            ) {
                                Text(
                                    when {
                                        downloadingUpdate -> "${(downloadProgress * 100).toInt()}%"
                                        downloadedReady -> "立即安装"
                                        else -> "立即更新"
                                    }
                                )
                            }
                        } else {
                            FilledTonalButton(
                                onClick = onCheckUpdates,
                                enabled = !checkingUpdate,
                                shape = RoundedCornerShape(999.dp),
                                contentPadding = PaddingValues(horizontal = 14.dp, vertical = 6.dp)
                            ) {
                                Text(if (checkingUpdate) "检查中..." else "检查更新")
                            }
                        }
                    }

                    if (downloadingUpdate) {
                        LinearProgressIndicator(
                            progress = { downloadProgress.coerceIn(0f, 1f) },
                            modifier = Modifier.fillMaxWidth()
                        )
                    }

                    if (availableUpdate != null && availableUpdate.releaseNotes.isNotBlank()) {
                        Surface(
                            color = PhasorColors.PorcelainCanvas,
                            shape = RoundedCornerShape(12.dp),
                            modifier = Modifier.fillMaxWidth()
                        ) {
                            Text(
                                text = availableUpdate.releaseNotes,
                                style = MaterialTheme.typography.bodySmall,
                                color = PhasorColors.InkSecondary,
                                maxLines = 5,
                                overflow = TextOverflow.Ellipsis,
                                modifier = Modifier.padding(10.dp)
                            )
                        }
                    }
                }
            }
        }

        items(hosts, key = { it.id }) { host ->
            val isActive = host.id == activeHost?.id
            Surface(
                onClick = { onSelectHost(host) },
                color = PhasorColors.CardWhite,
                shape = RoundedCornerShape(16.dp),
                border = BorderStroke(
                    1.dp,
                    if (isActive) PhasorColors.SkyAccent else PhasorColors.HairlineBorder
                ),
                modifier = Modifier.fillMaxWidth()
            ) {
                Row(
                    modifier = Modifier
                        .fillMaxWidth()
                        .padding(12.dp),
                    verticalAlignment = Alignment.CenterVertically
                ) {
                    Icon(
                        if (isActive) Icons.Default.CheckCircle else Icons.Default.Computer,
                        contentDescription = null,
                        tint = if (isActive) PhasorColors.SkyAccent else PhasorColors.InkMuted
                    )
                    Spacer(Modifier.width(10.dp))
                    Column(modifier = Modifier.weight(1f)) {
                        Text(host.name, fontWeight = FontWeight.SemiBold)
                        Text(host.baseUrl, style = MaterialTheme.typography.labelSmall, color = PhasorColors.InkSecondary)
                    }
                    IconButton(onClick = { onRemoveHost(host.id) }) {
                        Icon(Icons.Default.Delete, contentDescription = "移除", tint = PhasorColors.InkMuted)
                    }
                }
            }
        }
    }
}
