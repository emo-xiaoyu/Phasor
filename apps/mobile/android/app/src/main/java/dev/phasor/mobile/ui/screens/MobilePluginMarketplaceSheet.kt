package dev.phasor.mobile.ui.screens

import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.LazyRow
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.rounded.Check
import androidx.compose.material.icons.rounded.Close
import androidx.compose.material.icons.rounded.DeleteOutline
import androidx.compose.material.icons.rounded.Download
import androidx.compose.material.icons.rounded.Extension
import androidx.compose.material.icons.rounded.Refresh
import androidx.compose.material.icons.rounded.Settings
import androidx.compose.material.icons.rounded.Sync
import androidx.compose.material.icons.rounded.Verified
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.PasswordVisualTransformation
import androidx.compose.ui.text.input.VisualTransformation
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import dev.phasor.mobile.model.MobileMarketplaceEntry
import dev.phasor.mobile.model.MobileRuntimePlugin
import dev.phasor.mobile.ui.theme.PhasorColors

@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun MobilePluginMarketplaceSheet(
    installedPlugins: List<MobileRuntimePlugin>,
    marketplacePlugins: List<MobileMarketplaceEntry>,
    loading: Boolean,
    busyPluginId: String?,
    statusBanner: String?,
    onRefresh: () -> Unit,
    onInstall: (String) -> Unit,
    onToggleEnabled: (String, Boolean) -> Unit,
    onTrustPlugin: (String) -> Unit,
    onSaveConfig: (String, Map<String, String>) -> Unit,
    onSyncTasks: (String) -> Unit,
    onUninstall: (String) -> Unit,
    onDismiss: () -> Unit
) {
    var tab by remember { mutableIntStateOf(0) } // 0 = 商店, 1 = 已安装
    var searchQuery by remember { mutableStateOf("") }
    var editingConfigId by remember { mutableStateOf<String?>(null) }

    val installedIds = remember(installedPlugins) { installedPlugins.map { it.id }.toSet() }
    val filteredStore = remember(marketplacePlugins, searchQuery) {
        val q = searchQuery.trim().lowercase()
        if (q.isEmpty()) marketplacePlugins
        else marketplacePlugins.filter {
            it.id.lowercase().contains(q) ||
                it.name.pick().lowercase().contains(q) ||
                it.description.pick().lowercase().contains(q) ||
                it.categories.any { c -> c.lowercase().contains(q) }
        }
    }

    ModalBottomSheet(
        onDismissRequest = onDismiss,
        containerColor = PhasorColors.PorcelainCanvas,
        shape = RoundedCornerShape(topStart = 28.dp, topEnd = 28.dp)
    ) {
        Column(
            modifier = Modifier
                .fillMaxWidth()
                .heightIn(min = 420.dp, max = 680.dp)
                .navigationBarsPadding()
                .imePadding()
                .padding(horizontal = 16.dp)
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
                    Box(
                        modifier = Modifier
                            .size(34.dp)
                            .clip(CircleShape)
                            .background(PhasorColors.M3PrimaryContainer),
                        contentAlignment = Alignment.Center
                    ) {
                        Icon(
                            Icons.Rounded.Extension,
                            contentDescription = null,
                            tint = PhasorColors.M3Primary,
                            modifier = Modifier.size(18.dp)
                        )
                    }
                    Column {
                        Text("桌面端插件市场", style = MaterialTheme.typography.titleMedium)
                        Text(
                            "PR 审核商店与本地零 PR 热加载插件远程管控",
                            style = MaterialTheme.typography.bodySmall,
                            fontSize = 11.5.sp
                        )
                    }
                }

                Row(verticalAlignment = Alignment.CenterVertically) {
                    IconButton(onClick = onRefresh, enabled = !loading) {
                        Icon(Icons.Rounded.Refresh, contentDescription = "刷新")
                    }
                    IconButton(onClick = onDismiss) {
                        Icon(Icons.Rounded.Close, contentDescription = "关闭")
                    }
                }
            }

            Spacer(Modifier.height(10.dp))

            // Segmented Tabs
            Row(
                modifier = Modifier.fillMaxWidth(),
                horizontalArrangement = Arrangement.spacedBy(8.dp)
            ) {
                FilterChip(
                    selected = tab == 0,
                    onClick = { tab = 0 },
                    shape = RoundedCornerShape(999.dp),
                    label = { Text("插件商店 (${marketplacePlugins.size})") }
                )
                FilterChip(
                    selected = tab == 1,
                    onClick = { tab = 1 },
                    shape = RoundedCornerShape(999.dp),
                    label = { Text("已安装 (${installedPlugins.size})") }
                )
            }

            if (!statusBanner.isNullOrBlank()) {
                Surface(
                    color = PhasorColors.SkySoft,
                    shape = RoundedCornerShape(12.dp),
                    border = BorderStroke(1.dp, PhasorColors.M3Primary.copy(alpha = 0.25f)),
                    modifier = Modifier
                        .fillMaxWidth()
                        .padding(vertical = 6.dp)
                ) {
                    Text(
                        text = statusBanner,
                        style = MaterialTheme.typography.bodySmall,
                        color = PhasorColors.M3OnPrimaryContainer,
                        modifier = Modifier.padding(horizontal = 12.dp, vertical = 8.dp)
                    )
                }
            }

            if (tab == 0) {
                OutlinedTextField(
                    value = searchQuery,
                    onValueChange = { searchQuery = it },
                    placeholder = { Text("搜索 GitHub / Jira / Linear / 飞书项目 / 禅道...") },
                    singleLine = true,
                    shape = RoundedCornerShape(14.dp),
                    modifier = Modifier
                        .fillMaxWidth()
                        .padding(vertical = 6.dp)
                )
            }

            if (loading && marketplacePlugins.isEmpty() && installedPlugins.isEmpty()) {
                Box(modifier = Modifier.fillMaxSize(), contentAlignment = Alignment.Center) {
                    CircularProgressIndicator(color = PhasorColors.M3Primary)
                }
            } else if (tab == 0) {
                LazyColumn(
                    modifier = Modifier.weight(1f),
                    verticalArrangement = Arrangement.spacedBy(10.dp),
                    contentPadding = PaddingValues(vertical = 8.dp)
                ) {
                    items(filteredStore, key = { it.id }) { item ->
                        val isInstalled = installedIds.contains(item.id)
                        val isBusy = busyPluginId == item.id
                        Surface(
                            color = PhasorColors.CardWhite,
                            shape = RoundedCornerShape(18.dp),
                            border = BorderStroke(1.dp, PhasorColors.M3OutlineSoft),
                            modifier = Modifier.fillMaxWidth()
                        ) {
                            Column(
                                modifier = Modifier.padding(14.dp),
                                verticalArrangement = Arrangement.spacedBy(8.dp)
                            ) {
                                Row(
                                    modifier = Modifier.fillMaxWidth(),
                                    verticalAlignment = Alignment.CenterVertically,
                                    horizontalArrangement = Arrangement.SpaceBetween
                                ) {
                                    Column(modifier = Modifier.weight(1f)) {
                                        Row(
                                            verticalAlignment = Alignment.CenterVertically,
                                            horizontalArrangement = Arrangement.spacedBy(5.dp)
                                        ) {
                                            Text(
                                                text = item.name.pick(),
                                                style = MaterialTheme.typography.titleMedium,
                                                maxLines = 1,
                                                overflow = TextOverflow.Ellipsis
                                            )
                                            if (item.verified) {
                                                Icon(
                                                    Icons.Rounded.Verified,
                                                    contentDescription = "已审核",
                                                    tint = PhasorColors.SkyAccent,
                                                    modifier = Modifier.size(15.dp)
                                                )
                                            }
                                        }
                                        Text(
                                            text = "v${item.version} · ${item.author.name}",
                                            style = MaterialTheme.typography.labelSmall,
                                            color = PhasorColors.InkMuted
                                        )
                                    }

                                    if (isInstalled) {
                                        Surface(
                                            color = PhasorColors.EmeraldSoft,
                                            shape = RoundedCornerShape(999.dp)
                                        ) {
                                            Row(
                                                verticalAlignment = Alignment.CenterVertically,
                                                horizontalArrangement = Arrangement.spacedBy(4.dp),
                                                modifier = Modifier.padding(horizontal = 10.dp, vertical = 5.dp)
                                            ) {
                                                Icon(
                                                    Icons.Rounded.Check,
                                                    contentDescription = null,
                                                    tint = PhasorColors.Emerald,
                                                    modifier = Modifier.size(13.dp)
                                                )
                                                Text(
                                                    "已安装",
                                                    color = PhasorColors.Emerald,
                                                    fontSize = 11.5.sp,
                                                    fontWeight = FontWeight.SemiBold
                                                )
                                            }
                                        }
                                    } else {
                                        FilledTonalButton(
                                            onClick = { onInstall(item.id) },
                                            enabled = !isBusy,
                                            shape = RoundedCornerShape(999.dp),
                                            contentPadding = PaddingValues(horizontal = 12.dp, vertical = 4.dp),
                                            modifier = Modifier.height(32.dp)
                                        ) {
                                            if (isBusy) {
                                                CircularProgressIndicator(
                                                    modifier = Modifier.size(13.dp),
                                                    strokeWidth = 1.8.dp
                                                )
                                            } else {
                                                Icon(
                                                    Icons.Rounded.Download,
                                                    contentDescription = null,
                                                    modifier = Modifier.size(14.dp)
                                                )
                                                Spacer(Modifier.width(4.dp))
                                                Text("安装", fontSize = 12.sp)
                                            }
                                        }
                                    }
                                }

                                Text(
                                    text = item.description.pick(),
                                    style = MaterialTheme.typography.bodySmall,
                                    color = PhasorColors.InkSecondary
                                )

                                if (item.permissions.isNotEmpty()) {
                                    LazyRow(horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                                        items(item.permissions) { perm ->
                                            Surface(
                                                color = PhasorColors.M3SurfaceContainer,
                                                shape = RoundedCornerShape(999.dp)
                                            ) {
                                                Text(
                                                    text = perm,
                                                    style = MaterialTheme.typography.labelSmall,
                                                    color = PhasorColors.InkMuted,
                                                    fontSize = 10.sp,
                                                    modifier = Modifier.padding(horizontal = 7.dp, vertical = 2.dp)
                                                )
                                            }
                                        }
                                    }
                                }
                            }
                        }
                    }
                }
            } else {
                if (installedPlugins.isEmpty()) {
                    Box(modifier = Modifier.fillMaxSize(), contentAlignment = Alignment.Center) {
                        Text("桌面端暂未安装任何插件，可在「插件商店」一键安装", style = MaterialTheme.typography.bodySmall)
                    }
                } else {
                    LazyColumn(
                        modifier = Modifier.weight(1f),
                        verticalArrangement = Arrangement.spacedBy(10.dp),
                        contentPadding = PaddingValues(vertical = 8.dp)
                    ) {
                        items(installedPlugins, key = { it.id }) { pl ->
                            val isEditing = editingConfigId == pl.id
                            val isBusy = busyPluginId == pl.id
                            var draftConfig by remember(pl.id, pl.config) {
                                mutableStateOf(pl.config)
                            }
                            val sourceLabel = when (pl.source) {
                                "marketplace" -> "官方商店"
                                "local-workspace" -> "仓库插件"
                                else -> "本地热加载"
                            }

                            Surface(
                                color = PhasorColors.CardWhite,
                                shape = RoundedCornerShape(18.dp),
                                border = BorderStroke(1.dp, PhasorColors.M3OutlineSoft),
                                modifier = Modifier.fillMaxWidth()
                            ) {
                                Column(
                                    modifier = Modifier.padding(14.dp),
                                    verticalArrangement = Arrangement.spacedBy(8.dp)
                                ) {
                                    Row(
                                        modifier = Modifier.fillMaxWidth(),
                                        verticalAlignment = Alignment.CenterVertically,
                                        horizontalArrangement = Arrangement.SpaceBetween
                                    ) {
                                        Column(modifier = Modifier.weight(1f)) {
                                            Row(
                                                verticalAlignment = Alignment.CenterVertically,
                                                horizontalArrangement = Arrangement.spacedBy(6.dp)
                                            ) {
                                                Text(
                                                    text = pl.manifest.name.pick().ifBlank { pl.id },
                                                    style = MaterialTheme.typography.titleMedium
                                                )
                                                Surface(
                                                    color = PhasorColors.M3SurfaceContainer,
                                                    shape = RoundedCornerShape(999.dp)
                                                ) {
                                                    Text(
                                                        text = sourceLabel,
                                                        fontSize = 10.sp,
                                                        color = PhasorColors.InkSecondary,
                                                        modifier = Modifier.padding(horizontal = 7.dp, vertical = 2.dp)
                                                    )
                                                }
                                            }
                                            Text(
                                                text = "v${pl.manifest.version} · ${pl.id}",
                                                style = MaterialTheme.typography.labelSmall,
                                                color = PhasorColors.InkMuted
                                            )
                                        }

                                        if (!pl.trusted) {
                                            FilledTonalButton(
                                                onClick = { onTrustPlugin(pl.id) },
                                                enabled = !isBusy,
                                                shape = RoundedCornerShape(999.dp),
                                                colors = ButtonDefaults.filledTonalButtonColors(
                                                    containerColor = PhasorColors.AmberSoft,
                                                    contentColor = PhasorColors.Amber
                                                )
                                            ) {
                                                Text("信任启用", fontSize = 12.sp)
                                            }
                                        } else {
                                            Switch(
                                                checked = pl.enabled,
                                                onCheckedChange = { onToggleEnabled(pl.id, it) }
                                            )
                                        }
                                    }

                                    Text(
                                        text = pl.manifest.description.pick(),
                                        style = MaterialTheme.typography.bodySmall,
                                        color = PhasorColors.InkSecondary
                                    )

                                    if (!pl.lastError.isNullOrBlank()) {
                                        Text(
                                            text = pl.lastError,
                                            style = MaterialTheme.typography.bodySmall,
                                            color = PhasorColors.Rose
                                        )
                                    }

                                    Row(
                                        horizontalArrangement = Arrangement.spacedBy(8.dp),
                                        verticalAlignment = Alignment.CenterVertically
                                    ) {
                                        if (pl.manifest.configSchema.isNotEmpty() && pl.trusted) {
                                            OutlinedButton(
                                                onClick = {
                                                    editingConfigId = if (isEditing) null else pl.id
                                                },
                                                shape = RoundedCornerShape(999.dp),
                                                contentPadding = PaddingValues(horizontal = 10.dp, vertical = 4.dp),
                                                modifier = Modifier.height(32.dp)
                                            ) {
                                                Icon(
                                                    Icons.Rounded.Settings,
                                                    contentDescription = null,
                                                    modifier = Modifier.size(14.dp)
                                                )
                                                Spacer(Modifier.width(4.dp))
                                                Text("配置", fontSize = 12.sp)
                                            }
                                        }

                                        if (pl.manifest.contributes.taskSources.isNotEmpty() && pl.enabled && pl.trusted) {
                                            FilledTonalButton(
                                                onClick = { onSyncTasks(pl.id) },
                                                enabled = !isBusy,
                                                shape = RoundedCornerShape(999.dp),
                                                contentPadding = PaddingValues(horizontal = 10.dp, vertical = 4.dp),
                                                modifier = Modifier.height(32.dp)
                                            ) {
                                                Icon(
                                                    Icons.Rounded.Sync,
                                                    contentDescription = null,
                                                    modifier = Modifier.size(14.dp)
                                                )
                                                Spacer(Modifier.width(4.dp))
                                                Text(if (isBusy) "同步中..." else "同步任务", fontSize = 12.sp)
                                            }
                                        }

                                        Spacer(Modifier.weight(1f))

                                        IconButton(
                                            onClick = { onUninstall(pl.id) },
                                            enabled = !isBusy,
                                            modifier = Modifier.size(32.dp)
                                        ) {
                                            Icon(
                                                Icons.Rounded.DeleteOutline,
                                                contentDescription = "卸载",
                                                tint = PhasorColors.InkMuted,
                                                modifier = Modifier.size(18.dp)
                                            )
                                        }
                                    }

                                    if (isEditing) {
                                        HorizontalDivider(color = PhasorColors.HairlineBorder)
                                        Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
                                            pl.manifest.configSchema.forEach { field ->
                                                OutlinedTextField(
                                                    value = draftConfig[field.key] ?: field.defaultValue,
                                                    onValueChange = { v ->
                                                        draftConfig = draftConfig + (field.key to v)
                                                    },
                                                    label = {
                                                        Text(
                                                            field.label.pick() + if (field.required) " *" else ""
                                                        )
                                                    },
                                                    placeholder = {
                                                        if (field.placeholder.isNotBlank()) Text(field.placeholder)
                                                    },
                                                    visualTransformation = if (field.type == "secret" || field.secret) {
                                                        PasswordVisualTransformation()
                                                    } else {
                                                        VisualTransformation.None
                                                    },
                                                    singleLine = true,
                                                    shape = RoundedCornerShape(12.dp),
                                                    modifier = Modifier.fillMaxWidth()
                                                )
                                            }
                                            Row(
                                                modifier = Modifier.fillMaxWidth(),
                                                horizontalArrangement = Arrangement.End
                                            ) {
                                                TextButton(onClick = { editingConfigId = null }) {
                                                    Text("取消")
                                                }
                                                Button(
                                                    onClick = {
                                                        onSaveConfig(pl.id, draftConfig)
                                                        editingConfigId = null
                                                    },
                                                    shape = RoundedCornerShape(999.dp)
                                                ) {
                                                    Text("保存配置")
                                                }
                                            }
                                        }
                                    }
                                }
                            }
                        }
                    }
                }
            }
        }
    }
}
