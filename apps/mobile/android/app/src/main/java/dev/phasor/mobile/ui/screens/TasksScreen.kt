package dev.phasor.mobile.ui.screens

import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.LazyRow
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.rounded.AccountTree
import androidx.compose.material.icons.rounded.Add
import androidx.compose.material.icons.rounded.ChevronRight
import androidx.compose.material.icons.rounded.Close
import androidx.compose.material.icons.rounded.ExpandLess
import androidx.compose.material.icons.rounded.ExpandMore
import androidx.compose.material.icons.rounded.Refresh
import androidx.compose.material.icons.rounded.Search
import androidx.compose.material.icons.rounded.SystemUpdate
import androidx.compose.material.icons.rounded.VerifiedUser
import androidx.compose.material3.*
import androidx.compose.material3.pulltorefresh.PullToRefreshBox
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import dev.phasor.mobile.data.AppUpdateInfo
import dev.phasor.mobile.model.*
import dev.phasor.mobile.ui.components.AgentBrandIcon
import dev.phasor.mobile.ui.components.ModelBrandIcon
import dev.phasor.mobile.ui.components.PhasorLogoIcon
import dev.phasor.mobile.ui.components.agentDisplayName
import dev.phasor.mobile.ui.components.shortModelLabel
import dev.phasor.mobile.ui.theme.PhasorColors

@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun TasksScreen(
    hostName: String,
    connectionState: ConnectionState,
    tasks: List<TaskItem>,
    agents: List<AgentDetection>,
    approvals: List<ApprovalRequest>,
    questions: List<UserQuestionRequest>,
    diffByTask: Map<String, DiffResponse>,
    loading: Boolean,
    availableUpdate: AppUpdateInfo? = null,
    downloadingUpdate: Boolean = false,
    downloadProgress: Float = 0f,
    downloadedReady: Boolean = false,
    updateStatusMessage: String? = null,
    onRefresh: () -> Unit,
    onSelectTask: (String) -> Unit,
    onOpenApprovals: () -> Unit,
    onTriggerUpdate: () -> Unit = {},
    onDismissUpdate: () -> Unit = {},
    onCreateTask: (
        title: String,
        repoPath: String,
        agentId: String,
        initialPrompt: String,
        description: String,
        useWorktree: Boolean
    ) -> Unit
) {
    var statusFilter by remember { mutableStateOf("all") }
    var searchQuery by remember { mutableStateOf("") }
    var showCreateSheet by remember { mutableStateOf(false) }

    val pendingApprovalCount = approvals.size + questions.size
    val pendingTaskIds = remember(approvals, questions) {
        (approvals.map { it.taskId } + questions.map { it.taskId }).toSet()
    }

    val rootTasks = remember(tasks) {
        tasks.filter { it.parentTaskId.isNullOrBlank() }
    }
    val subTopicCountByParent = remember(tasks) {
        tasks.filter { !it.parentTaskId.isNullOrBlank() }
            .groupingBy { it.parentTaskId!! }
            .eachCount()
    }
    val recentRepos = remember(tasks) {
        tasks.map { it.repoPath.trim() }
            .filter { it.isNotBlank() }
            .distinct()
            .take(5)
    }

    val filteredTasks = remember(rootTasks, statusFilter, searchQuery, pendingTaskIds) {
        val q = searchQuery.trim().lowercase()
        rootTasks.filter { task ->
            val matchesFilter = when (statusFilter) {
                "running" -> task.status == "running"
                "pending" -> pendingTaskIds.contains(task.id) || task.status == "review"
                "done" -> task.status == "done"
                else -> true
            }
            val matchesSearch = q.isEmpty() ||
                task.title.lowercase().contains(q) ||
                task.repoPath.lowercase().contains(q) ||
                task.branchName.lowercase().contains(q) ||
                task.activeAgentId.lowercase().contains(q)
            matchesFilter && matchesSearch
        }
    }

    if (showCreateSheet) {
        QuickCreateTaskSheet(
            agents = agents,
            recentRepos = recentRepos,
            defaultRepoPath = recentRepos.firstOrNull().orEmpty(),
            onDismiss = { showCreateSheet = false },
            onCreate = { title, repo, agent, prompt, desc, useWorktree ->
                showCreateSheet = false
                onCreateTask(title, repo, agent, prompt, desc, useWorktree)
            }
        )
    }

    Scaffold(
        containerColor = PhasorColors.PorcelainCanvas,
        floatingActionButton = {
            ExtendedFloatingActionButton(
                onClick = { showCreateSheet = true },
                shape = RoundedCornerShape(18.dp),
                containerColor = PhasorColors.M3PrimaryContainer,
                contentColor = PhasorColors.M3OnPrimaryContainer,
                elevation = FloatingActionButtonDefaults.elevation(defaultElevation = 2.dp),
                icon = { Icon(Icons.Rounded.Add, contentDescription = null) },
                text = { Text("新建任务", fontWeight = FontWeight.SemiBold) }
            )
        }
    ) { padding ->
        Column(
            modifier = Modifier
                .fillMaxSize()
                .padding(padding)
                .padding(horizontal = 16.dp)
        ) {
            // Single-row App Header
            Row(
                modifier = Modifier
                    .fillMaxWidth()
                    .padding(top = 12.dp, bottom = 10.dp),
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.SpaceBetween
            ) {
                Row(
                    verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.spacedBy(10.dp)
                ) {
                    PhasorLogoIcon(size = 30.dp)
                    Column {
                        Text("Phasor", style = MaterialTheme.typography.titleLarge)
                    }
                }

                Row(
                    verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.spacedBy(6.dp)
                ) {
                    val (dotColor, statusText) = when (connectionState) {
                        ConnectionState.CONNECTED -> PhasorColors.Emerald to hostName.take(14)
                        ConnectionState.CONNECTING -> PhasorColors.Amber to "连接中"
                        ConnectionState.RECONNECTING -> PhasorColors.Amber to "重连中"
                        ConnectionState.DISCONNECTED -> PhasorColors.Rose to "离线"
                    }
                    Surface(
                        color = PhasorColors.CardWhite,
                        shape = RoundedCornerShape(999.dp),
                        border = BorderStroke(1.dp, PhasorColors.M3OutlineSoft)
                    ) {
                        Row(
                            verticalAlignment = Alignment.CenterVertically,
                            horizontalArrangement = Arrangement.spacedBy(6.dp),
                            modifier = Modifier.padding(horizontal = 10.dp, vertical = 5.dp)
                        ) {
                            Box(
                                modifier = Modifier
                                    .size(7.dp)
                                    .clip(CircleShape)
                                    .background(dotColor)
                            )
                            Text(
                                text = statusText,
                                style = MaterialTheme.typography.labelMedium,
                                color = PhasorColors.InkPrimary,
                                maxLines = 1,
                                overflow = TextOverflow.Ellipsis
                            )
                        }
                    }

                    FilledTonalIconButton(
                        onClick = onRefresh,
                        modifier = Modifier.size(34.dp),
                        colors = IconButtonDefaults.filledTonalIconButtonColors(
                            containerColor = PhasorColors.M3SurfaceContainer,
                            contentColor = PhasorColors.InkPrimary
                        )
                    ) {
                        Icon(
                            Icons.Rounded.Refresh,
                            contentDescription = "刷新",
                            modifier = Modifier.size(18.dp)
                        )
                    }
                }
            }

            // Material 3 Tonal Pill Search Bar
            Surface(
                color = PhasorColors.M3SurfaceContainer,
                shape = RoundedCornerShape(999.dp),
                modifier = Modifier
                    .fillMaxWidth()
                    .padding(bottom = 10.dp)
            ) {
                Row(
                    verticalAlignment = Alignment.CenterVertically,
                    modifier = Modifier.padding(horizontal = 14.dp, vertical = 2.dp)
                ) {
                    Icon(
                        Icons.Rounded.Search,
                        contentDescription = null,
                        tint = PhasorColors.InkSecondary,
                        modifier = Modifier.size(18.dp)
                    )
                    TextField(
                        value = searchQuery,
                        onValueChange = { searchQuery = it },
                        placeholder = {
                            Text(
                                "搜索任务、仓库或分支...",
                                style = MaterialTheme.typography.bodyMedium,
                                color = PhasorColors.InkMuted
                            )
                        },
                        singleLine = true,
                        colors = TextFieldDefaults.colors(
                            focusedContainerColor = Color.Transparent,
                            unfocusedContainerColor = Color.Transparent,
                            focusedIndicatorColor = Color.Transparent,
                            unfocusedIndicatorColor = Color.Transparent
                        ),
                        modifier = Modifier.weight(1f)
                    )
                    if (searchQuery.isNotEmpty()) {
                        IconButton(
                            onClick = { searchQuery = "" },
                            modifier = Modifier.size(28.dp)
                        ) {
                            Icon(
                                Icons.Rounded.Close,
                                contentDescription = "清除",
                                tint = PhasorColors.InkSecondary,
                                modifier = Modifier.size(16.dp)
                            )
                        }
                    }
                }
            }

            // In-App Release Update Banner (direct APK download & install)
            if (availableUpdate != null) {
                Surface(
                    color = PhasorColors.SkySoft,
                    shape = RoundedCornerShape(18.dp),
                    border = BorderStroke(1.dp, PhasorColors.M3Primary.copy(alpha = 0.25f)),
                    modifier = Modifier
                        .fillMaxWidth()
                        .padding(bottom = 10.dp)
                ) {
                    Column(
                        modifier = Modifier.padding(horizontal = 14.dp, vertical = 10.dp),
                        verticalArrangement = Arrangement.spacedBy(8.dp)
                    ) {
                        Row(
                            verticalAlignment = Alignment.CenterVertically,
                            horizontalArrangement = Arrangement.spacedBy(10.dp)
                        ) {
                            Box(
                                modifier = Modifier
                                    .size(30.dp)
                                    .clip(CircleShape)
                                    .background(PhasorColors.M3Primary.copy(alpha = 0.14f)),
                                contentAlignment = Alignment.Center
                            ) {
                                Icon(
                                    Icons.Rounded.SystemUpdate,
                                    contentDescription = null,
                                    tint = PhasorColors.M3Primary,
                                    modifier = Modifier.size(16.dp)
                                )
                            }
                            Column(modifier = Modifier.weight(1f)) {
                                Text(
                                    text = "发现新版 Phasor v${availableUpdate.version}",
                                    style = MaterialTheme.typography.labelMedium,
                                    color = PhasorColors.M3OnPrimaryContainer
                                )
                                Text(
                                    text = updateStatusMessage ?: "点击一键下载并覆盖更新，保留全部配对记录",
                                    style = MaterialTheme.typography.bodySmall,
                                    color = PhasorColors.InkSecondary,
                                    maxLines = 2,
                                    overflow = TextOverflow.Ellipsis
                                )
                            }
                            FilledTonalButton(
                                onClick = onTriggerUpdate,
                                enabled = !downloadingUpdate,
                                contentPadding = PaddingValues(horizontal = 12.dp, vertical = 0.dp),
                                modifier = Modifier.height(32.dp),
                                shape = RoundedCornerShape(999.dp),
                                colors = ButtonDefaults.filledTonalButtonColors(
                                    containerColor = PhasorColors.M3Primary,
                                    contentColor = Color.White
                                )
                            ) {
                                Text(
                                    text = when {
                                        downloadingUpdate -> "${(downloadProgress * 100).toInt()}%"
                                        downloadedReady -> "立即安装"
                                        else -> "立即更新"
                                    },
                                    fontSize = 12.sp,
                                    fontWeight = FontWeight.SemiBold
                                )
                            }
                            if (!downloadingUpdate) {
                                IconButton(
                                    onClick = onDismissUpdate,
                                    modifier = Modifier.size(26.dp)
                                ) {
                                    Icon(
                                        Icons.Rounded.Close,
                                        contentDescription = "稍后提醒",
                                        tint = PhasorColors.InkSecondary,
                                        modifier = Modifier.size(15.dp)
                                    )
                                }
                            }
                        }
                        if (downloadingUpdate) {
                            LinearProgressIndicator(
                                progress = { downloadProgress.coerceIn(0f, 1f) },
                                modifier = Modifier
                                    .fillMaxWidth()
                                    .height(4.dp)
                                    .clip(RoundedCornerShape(999.dp)),
                                color = PhasorColors.M3Primary,
                                trackColor = PhasorColors.M3PrimaryContainer
                            )
                        }
                    }
                }
            }

            // Pending Approval Banner (opens batch approvals sheet)
            if (pendingApprovalCount > 0) {
                Surface(
                    onClick = onOpenApprovals,
                    color = PhasorColors.AmberSoft,
                    shape = RoundedCornerShape(18.dp),
                    border = BorderStroke(1.dp, PhasorColors.Amber.copy(alpha = 0.28f)),
                    modifier = Modifier
                        .fillMaxWidth()
                        .padding(bottom = 10.dp)
                ) {
                    Row(
                        verticalAlignment = Alignment.CenterVertically,
                        horizontalArrangement = Arrangement.spacedBy(10.dp),
                        modifier = Modifier.padding(horizontal = 14.dp, vertical = 10.dp)
                    ) {
                        Box(
                            modifier = Modifier
                                .size(30.dp)
                                .clip(CircleShape)
                                .background(PhasorColors.Amber.copy(alpha = 0.14f)),
                            contentAlignment = Alignment.Center
                        ) {
                            Icon(
                                Icons.Rounded.VerifiedUser,
                                contentDescription = null,
                                tint = PhasorColors.Amber,
                                modifier = Modifier.size(16.dp)
                            )
                        }
                        Column(modifier = Modifier.weight(1f)) {
                            Text(
                                text = "$pendingApprovalCount 项待确认审批或提问",
                                style = MaterialTheme.typography.labelMedium,
                                color = PhasorColors.Amber
                            )
                            Text(
                                text = "轻触立即在手机端批复桌面 Agent",
                                style = MaterialTheme.typography.bodySmall,
                                color = PhasorColors.InkSecondary
                            )
                        }
                        Icon(
                            Icons.Rounded.ChevronRight,
                            contentDescription = null,
                            tint = PhasorColors.Amber
                        )
                    }
                }
            }

            // Rounded M3 Filter Pills
            val runningCount = rootTasks.count { it.status == "running" }
            val filters = listOf(
                "all" to "全部 (${rootTasks.size})",
                "running" to if (runningCount > 0) "运行中 ($runningCount)" else "运行中",
                "pending" to if (pendingApprovalCount > 0) "待处理 ($pendingApprovalCount)" else "待处理",
                "done" to "已完成"
            )
            LazyRow(
                horizontalArrangement = Arrangement.spacedBy(8.dp),
                modifier = Modifier.padding(bottom = 10.dp)
            ) {
                items(filters) { (key, label) ->
                    val selected = statusFilter == key
                    FilterChip(
                        selected = selected,
                        onClick = { statusFilter = key },
                        shape = RoundedCornerShape(999.dp),
                        border = FilterChipDefaults.filterChipBorder(
                            enabled = true,
                            selected = selected,
                            borderColor = PhasorColors.M3OutlineSoft,
                            selectedBorderColor = Color.Transparent
                        ),
                        colors = FilterChipDefaults.filterChipColors(
                            containerColor = PhasorColors.CardWhite,
                            selectedContainerColor = PhasorColors.M3PrimaryContainer,
                            labelColor = PhasorColors.InkSecondary,
                            selectedLabelColor = PhasorColors.M3OnPrimaryContainer
                        ),
                        label = { Text(label, fontWeight = if (selected) FontWeight.SemiBold else FontWeight.Medium) }
                    )
                }
            }

            PullToRefreshBox(
                isRefreshing = loading,
                onRefresh = onRefresh,
                modifier = Modifier.fillMaxSize()
            ) {
                if (loading && rootTasks.isEmpty()) {
                    Box(modifier = Modifier.fillMaxSize(), contentAlignment = Alignment.Center) {
                        CircularProgressIndicator(color = PhasorColors.M3Primary)
                    }
                } else if (filteredTasks.isEmpty()) {
                    Box(
                        modifier = Modifier
                            .fillMaxSize()
                            .verticalScroll(rememberScrollState()),
                        contentAlignment = Alignment.Center
                    ) {
                        Column(
                            horizontalAlignment = Alignment.CenterHorizontally,
                            verticalArrangement = Arrangement.spacedBy(8.dp)
                        ) {
                            Text(
                                text = if (searchQuery.isNotBlank()) "未找到匹配的任务会话" else "当前筛选下暂无任务",
                                style = MaterialTheme.typography.bodyMedium,
                                color = PhasorColors.InkSecondary
                            )
                            FilledTonalButton(onClick = { showCreateSheet = true }) {
                                Icon(Icons.Rounded.Add, contentDescription = null, modifier = Modifier.size(18.dp))
                                Spacer(Modifier.width(6.dp))
                                Text("3 秒新建桌面任务")
                            }
                        }
                    }
                } else {
                    LazyColumn(
                        modifier = Modifier.fillMaxSize(),
                        verticalArrangement = Arrangement.spacedBy(10.dp),
                        contentPadding = PaddingValues(bottom = 92.dp)
                    ) {
                        items(filteredTasks, key = { it.id }) { task ->
                            M3TaskCard(
                                task = task,
                                subTopicCount = subTopicCountByParent[task.id] ?: 0,
                                changedFilesCount = diffByTask[task.id]?.changedFiles?.size ?: 0,
                                hasPendingApproval = pendingTaskIds.contains(task.id),
                                onClick = { onSelectTask(task.id) }
                            )
                        }
                    }
                }
            }
        }
    }
}

@Composable
private fun M3TaskCard(
    task: TaskItem,
    subTopicCount: Int,
    changedFilesCount: Int,
    hasPendingApproval: Boolean,
    onClick: () -> Unit
) {
    val (badgeBg, badgeFg, statusLabel) = when {
        hasPendingApproval -> Triple(PhasorColors.AmberSoft, PhasorColors.Amber, "待审批")
        task.status == "running" -> Triple(PhasorColors.M3PrimaryContainer, PhasorColors.M3Primary, "运行中")
        task.status == "review" -> Triple(PhasorColors.AmberSoft, PhasorColors.Amber, "待验收")
        task.status == "done" -> Triple(PhasorColors.EmeraldSoft, PhasorColors.Emerald, "已完成")
        task.status == "blocked" -> Triple(PhasorColors.RoseSoft, PhasorColors.Rose, "阻塞")
        else -> Triple(PhasorColors.M3SurfaceContainer, PhasorColors.InkSecondary, "待开始")
    }

    val repoShort = remember(task.repoPath) {
        task.repoPath.trimEnd('/', '\\').substringAfterLast('\\').substringAfterLast('/')
    }
    val modelLabel = remember(task.activeModel) { shortModelLabel(task.activeModel) }

    Surface(
        onClick = onClick,
        color = PhasorColors.CardWhite,
        shape = RoundedCornerShape(22.dp),
        border = BorderStroke(1.dp, PhasorColors.M3OutlineSoft),
        modifier = Modifier.fillMaxWidth()
    ) {
        Column(
            modifier = Modifier.padding(horizontal = 16.dp, vertical = 14.dp),
            verticalArrangement = Arrangement.spacedBy(10.dp)
        ) {
            // Top Row: Real Agent Brand Icon + Title + Status Pill
            Row(
                modifier = Modifier.fillMaxWidth(),
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.spacedBy(10.dp)
            ) {
                Box(
                    modifier = Modifier
                        .size(34.dp)
                        .clip(RoundedCornerShape(11.dp))
                        .background(PhasorColors.M3SurfaceContainer),
                    contentAlignment = Alignment.Center
                ) {
                    AgentBrandIcon(agentId = task.activeAgentId, size = 20.dp)
                }

                Column(modifier = Modifier.weight(1f)) {
                    Text(
                        text = task.title,
                        style = MaterialTheme.typography.titleMedium,
                        maxLines = 1,
                        overflow = TextOverflow.Ellipsis
                    )
                    Row(
                        verticalAlignment = Alignment.CenterVertically,
                        horizontalArrangement = Arrangement.spacedBy(6.dp)
                    ) {
                        Text(
                            text = agentDisplayName(task.activeAgentId),
                            style = MaterialTheme.typography.bodySmall,
                            color = PhasorColors.InkSecondary
                        )
                        if (modelLabel.isNotBlank()) {
                            Text("·", color = PhasorColors.InkMuted, fontSize = 11.sp)
                            ModelBrandIcon(
                                modelName = task.activeModel,
                                fallbackAgentId = task.activeAgentId,
                                size = 12.dp
                            )
                            Text(
                                text = modelLabel,
                                style = MaterialTheme.typography.labelSmall,
                                color = PhasorColors.InkMuted,
                                maxLines = 1,
                                overflow = TextOverflow.Ellipsis
                            )
                        }
                    }
                }

                Surface(color = badgeBg, shape = RoundedCornerShape(999.dp)) {
                    Row(
                        verticalAlignment = Alignment.CenterVertically,
                        horizontalArrangement = Arrangement.spacedBy(5.dp),
                        modifier = Modifier.padding(horizontal = 9.dp, vertical = 4.dp)
                    ) {
                        if (task.status == "running" || hasPendingApproval) {
                            Box(
                                modifier = Modifier
                                    .size(6.dp)
                                    .clip(CircleShape)
                                    .background(badgeFg)
                            )
                        }
                        Text(
                            text = statusLabel,
                            color = badgeFg,
                            style = MaterialTheme.typography.labelMedium,
                            fontSize = 11.sp
                        )
                    }
                }
            }

            // Bottom Metadata Row: Repo/Branch + Sub-topics + Changed Files
            Row(
                modifier = Modifier.fillMaxWidth(),
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.spacedBy(8.dp)
            ) {
                val locText = buildString {
                    if (repoShort.isNotBlank()) append(repoShort)
                    if (task.branchName.isNotBlank()) {
                        if (isNotEmpty()) append(" · ")
                        append(task.branchName)
                    }
                }
                if (locText.isNotBlank()) {
                    Text(
                        text = locText,
                        style = MaterialTheme.typography.labelSmall,
                        color = PhasorColors.InkMuted,
                        maxLines = 1,
                        overflow = TextOverflow.Ellipsis,
                        modifier = Modifier.weight(1f)
                    )
                } else {
                    Spacer(Modifier.weight(1f))
                }

                if (subTopicCount > 0) {
                    Surface(
                        color = PhasorColors.M3SurfaceContainer,
                        shape = RoundedCornerShape(999.dp)
                    ) {
                        Row(
                            verticalAlignment = Alignment.CenterVertically,
                            horizontalArrangement = Arrangement.spacedBy(4.dp),
                            modifier = Modifier.padding(horizontal = 8.dp, vertical = 3.dp)
                        ) {
                            Icon(
                                Icons.Rounded.AccountTree,
                                contentDescription = null,
                                tint = PhasorColors.M3Primary,
                                modifier = Modifier.size(12.dp)
                            )
                            Text(
                                text = "$subTopicCount 协作",
                                style = MaterialTheme.typography.labelSmall,
                                color = PhasorColors.M3OnPrimaryContainer
                            )
                        }
                    }
                }

                if (changedFilesCount > 0) {
                    Surface(
                        color = PhasorColors.EmeraldSoft,
                        shape = RoundedCornerShape(999.dp)
                    ) {
                        Text(
                            text = "+$changedFilesCount 文件",
                            style = MaterialTheme.typography.labelSmall,
                            color = PhasorColors.Emerald,
                            modifier = Modifier.padding(horizontal = 8.dp, vertical = 3.dp)
                        )
                    }
                }
            }
        }
    }
}

@OptIn(ExperimentalMaterial3Api::class)
@Composable
private fun QuickCreateTaskSheet(
    agents: List<AgentDetection>,
    recentRepos: List<String>,
    defaultRepoPath: String,
    onDismiss: () -> Unit,
    onCreate: (
        title: String,
        repoPath: String,
        agentId: String,
        initialPrompt: String,
        description: String,
        useWorktree: Boolean
    ) -> Unit
) {
    var title by remember { mutableStateOf("") }
    var prompt by remember { mutableStateOf("") }
    var repoPath by remember { mutableStateOf(defaultRepoPath) }
    var description by remember { mutableStateOf("") }
    var useWorktree by remember { mutableStateOf(true) }
    var showAdvanced by remember { mutableStateOf(false) }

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
    var selectedAgent by remember { mutableStateOf(availableAgents.first().id) }

    ModalBottomSheet(
        onDismissRequest = onDismiss,
        containerColor = PhasorColors.CardWhite,
        shape = RoundedCornerShape(topStart = 28.dp, topEnd = 28.dp)
    ) {
        Column(
            modifier = Modifier
                .fillMaxWidth()
                .navigationBarsPadding()
                .imePadding()
                .verticalScroll(rememberScrollState())
                .padding(horizontal = 20.dp)
                .padding(bottom = 20.dp),
            verticalArrangement = Arrangement.spacedBy(14.dp)
        ) {
            Text("新建桌面任务", style = MaterialTheme.typography.titleLarge)

            OutlinedTextField(
                value = title,
                onValueChange = { title = it },
                label = { Text("任务标题") },
                placeholder = { Text("例如：排查远程隧道连接超时") },
                singleLine = true,
                shape = RoundedCornerShape(16.dp),
                modifier = Modifier.fillMaxWidth()
            )

            OutlinedTextField(
                value = prompt,
                onValueChange = { prompt = it },
                label = { Text("首轮指令（可选，填写后立即在桌面执行）") },
                placeholder = { Text("描述希望桌面 Agent 完成的工作...") },
                minLines = 2,
                maxLines = 4,
                shape = RoundedCornerShape(16.dp),
                modifier = Modifier.fillMaxWidth()
            )

            // Recent Project Chips + Path Input
            Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
                Text("桌面代码仓库", style = MaterialTheme.typography.labelMedium, color = PhasorColors.InkSecondary)
                if (recentRepos.isNotEmpty()) {
                    LazyRow(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                        items(recentRepos) { repo ->
                            val shortName = repo.trimEnd('/', '\\').substringAfterLast('\\').substringAfterLast('/')
                            val active = repoPath.trim() == repo
                            FilterChip(
                                selected = active,
                                onClick = { repoPath = repo },
                                shape = RoundedCornerShape(999.dp),
                                label = { Text(shortName.ifBlank { repo }) }
                            )
                        }
                    }
                }
                OutlinedTextField(
                    value = repoPath,
                    onValueChange = { repoPath = it },
                    placeholder = { Text("D:\\MyProject") },
                    singleLine = true,
                    shape = RoundedCornerShape(16.dp),
                    modifier = Modifier.fillMaxWidth()
                )
            }

            // Authentic Brand Icon Agent Selector
            Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
                Text("主力 Agent", style = MaterialTheme.typography.labelMedium, color = PhasorColors.InkSecondary)
                LazyRow(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                    items(availableAgents, key = { it.id }) { agent ->
                        val active = selectedAgent == agent.id
                        Surface(
                            onClick = { selectedAgent = agent.id },
                            color = if (active) PhasorColors.M3PrimaryContainer else PhasorColors.M3SurfaceContainer,
                            shape = RoundedCornerShape(16.dp),
                            border = BorderStroke(
                                width = if (active) 1.5.dp else 1.dp,
                                color = if (active) PhasorColors.M3Primary else PhasorColors.M3OutlineSoft
                            )
                        ) {
                            Row(
                                verticalAlignment = Alignment.CenterVertically,
                                horizontalArrangement = Arrangement.spacedBy(8.dp),
                                modifier = Modifier.padding(horizontal = 12.dp, vertical = 10.dp)
                            ) {
                                AgentBrandIcon(agentId = agent.id, size = 18.dp)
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

            // Collapsible Advanced Settings (clean 3-second default!)
            Surface(
                color = PhasorColors.PorcelainCanvas,
                shape = RoundedCornerShape(16.dp),
                modifier = Modifier.fillMaxWidth()
            ) {
                Column(modifier = Modifier.padding(horizontal = 14.dp, vertical = 10.dp)) {
                    Row(
                        modifier = Modifier
                            .fillMaxWidth()
                            .clickable { showAdvanced = !showAdvanced },
                        verticalAlignment = Alignment.CenterVertically,
                        horizontalArrangement = Arrangement.SpaceBetween
                    ) {
                        Text(
                            text = "高级设置（描述 · Git Worktree）",
                            style = MaterialTheme.typography.labelMedium,
                            color = PhasorColors.InkSecondary
                        )
                        Icon(
                            imageVector = if (showAdvanced) Icons.Rounded.ExpandLess else Icons.Rounded.ExpandMore,
                            contentDescription = null,
                            tint = PhasorColors.InkSecondary
                        )
                    }
                    if (showAdvanced) {
                        Spacer(Modifier.height(10.dp))
                        OutlinedTextField(
                            value = description,
                            onValueChange = { description = it },
                            label = { Text("任务背景说明（可选）") },
                            minLines = 2,
                            maxLines = 3,
                            shape = RoundedCornerShape(14.dp),
                            modifier = Modifier.fillMaxWidth()
                        )
                        Spacer(Modifier.height(8.dp))
                        Row(
                            modifier = Modifier.fillMaxWidth(),
                            verticalAlignment = Alignment.CenterVertically,
                            horizontalArrangement = Arrangement.SpaceBetween
                        ) {
                            Column(modifier = Modifier.weight(1f)) {
                                Text("独立 Git Worktree 隔离", style = MaterialTheme.typography.bodyMedium)
                                Text("避免污染主工作区，完成后一键合并", style = MaterialTheme.typography.bodySmall)
                            }
                            Switch(checked = useWorktree, onCheckedChange = { useWorktree = it })
                        }
                    }
                }
            }

            Button(
                onClick = { onCreate(title, repoPath, selectedAgent, prompt, description, useWorktree) },
                enabled = title.isNotBlank() && repoPath.isNotBlank(),
                shape = RoundedCornerShape(16.dp),
                colors = ButtonDefaults.buttonColors(
                    containerColor = PhasorColors.M3Primary,
                    contentColor = Color.White
                ),
                modifier = Modifier
                    .fillMaxWidth()
                    .height(50.dp)
            ) {
                Text(
                    text = if (prompt.isNotBlank()) "创建并在桌面端执行" else "创建任务会话",
                    fontWeight = FontWeight.SemiBold
                )
            }
        }
    }
}
