package dev.phasor.mobile.ui.screens

import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.rounded.ArrowBack
import androidx.compose.material.icons.filled.Computer
import androidx.compose.material.icons.filled.Delete
import androidx.compose.material.icons.filled.QrCodeScanner
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import dev.phasor.mobile.model.DesktopHostProfile
import dev.phasor.mobile.ui.components.QrScannerDialog
import dev.phasor.mobile.ui.theme.PhasorColors

@Composable
fun HostConnectScreen(
    hosts: List<DesktopHostProfile>,
    pairingBusy: Boolean,
    errorBanner: String?,
    onCancel: (() -> Unit)? = null,
    onScanQr: (String) -> Unit,
    onPairManual: (url: String, code: String, token: String, name: String) -> Unit,
    onSelectHost: (DesktopHostProfile) -> Unit,
    onRemoveHost: (String) -> Unit
) {
    var showScanner by remember { mutableStateOf(false) }
    var hostUrl by remember { mutableStateOf("") }
    var pairingCode by remember { mutableStateOf("") }
    var accessToken by remember { mutableStateOf("") }
    var hostAlias by remember { mutableStateOf("") }
    var useTokenMode by remember { mutableStateOf(false) }

    if (showScanner) {
        QrScannerDialog(
            onScanned = { raw ->
                showScanner = false
                onScanQr(raw)
            },
            onDismiss = { showScanner = false }
        )
    }

    Column(
        modifier = Modifier
            .fillMaxSize()
            .background(PhasorColors.PorcelainCanvas)
            .statusBarsPadding()
            .navigationBarsPadding()
            .verticalScroll(rememberScrollState())
            .padding(20.dp),
        verticalArrangement = Arrangement.spacedBy(16.dp)
    ) {
        Column(verticalArrangement = Arrangement.spacedBy(4.dp)) {
            Row(
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.spacedBy(6.dp)
            ) {
                if (onCancel != null) {
                    IconButton(
                        onClick = onCancel,
                        modifier = Modifier.size(34.dp)
                    ) {
                        Icon(
                            Icons.AutoMirrored.Rounded.ArrowBack,
                            contentDescription = "返回工作台",
                            tint = PhasorColors.InkPrimary
                        )
                    }
                }
                Text("连接桌面端 Phasor", style = MaterialTheme.typography.titleLarge)
            }
            Text(
                "手机同步查看任务会话与代码 Diff，所有 Agent CLI 与代码仍在你的桌面端执行。",
                style = MaterialTheme.typography.bodySmall
            )
        }

        if (!errorBanner.isNullOrBlank()) {
            Surface(
                color = PhasorColors.RoseSoft,
                shape = RoundedCornerShape(14.dp),
                border = BorderStroke(1.dp, PhasorColors.Rose.copy(alpha = 0.25f))
            ) {
                Text(
                    text = errorBanner,
                    color = PhasorColors.Rose,
                    style = MaterialTheme.typography.bodySmall,
                    modifier = Modifier.padding(12.dp)
                )
            }
        }

        // Primary Action: Native Camera QR Scan
        Button(
            onClick = { showScanner = true },
            enabled = !pairingBusy,
            shape = RoundedCornerShape(16.dp),
            modifier = Modifier
                .fillMaxWidth()
                .height(52.dp)
        ) {
            Icon(Icons.Default.QrCodeScanner, contentDescription = null)
            Spacer(Modifier.width(8.dp))
            Text("扫描桌面端配对二维码", fontWeight = FontWeight.SemiBold)
        }

        // Saved Desktop Hosts
        if (hosts.isNotEmpty()) {
            Surface(
                color = PhasorColors.CardWhite,
                shape = RoundedCornerShape(20.dp),
                border = BorderStroke(1.dp, PhasorColors.HairlineBorder)
            ) {
                Column(
                    modifier = Modifier.padding(16.dp),
                    verticalArrangement = Arrangement.spacedBy(10.dp)
                ) {
                    Text("已保存的桌面主机", style = MaterialTheme.typography.titleMedium)
                    hosts.forEach { host ->
                        Surface(
                            onClick = { onSelectHost(host) },
                            color = PhasorColors.PorcelainCanvas,
                            shape = RoundedCornerShape(14.dp)
                        ) {
                            Row(
                                modifier = Modifier
                                    .fillMaxWidth()
                                    .padding(horizontal = 12.dp, vertical = 10.dp),
                                verticalAlignment = Alignment.CenterVertically
                            ) {
                                Icon(
                                    Icons.Default.Computer,
                                    contentDescription = null,
                                    tint = PhasorColors.SkyAccent
                                )
                                Spacer(Modifier.width(10.dp))
                                Column(modifier = Modifier.weight(1f)) {
                                    Text(host.name, fontWeight = FontWeight.SemiBold)
                                    Text(host.baseUrl, style = MaterialTheme.typography.labelSmall, color = PhasorColors.InkSecondary)
                                }
                                IconButton(onClick = { onRemoveHost(host.id) }) {
                                    Icon(
                                        Icons.Default.Delete,
                                        contentDescription = "删除",
                                        tint = PhasorColors.InkMuted
                                    )
                                }
                            }
                        }
                    }
                }
            }
        }

        // Manual Connection Form
        Surface(
            color = PhasorColors.CardWhite,
            shape = RoundedCornerShape(20.dp),
            border = BorderStroke(1.dp, PhasorColors.HairlineBorder)
        ) {
            Column(
                modifier = Modifier.padding(16.dp),
                verticalArrangement = Arrangement.spacedBy(12.dp)
            ) {
                Text("手动连接桌面端", style = MaterialTheme.typography.titleMedium)

                OutlinedTextField(
                    value = hostUrl,
                    onValueChange = { hostUrl = it },
                    label = { Text("桌面端地址（HTTPS 隧道 / Tailscale / 局域网）") },
                    placeholder = { Text("https://phasor.yourdomain.com") },
                    singleLine = true,
                    modifier = Modifier.fillMaxWidth()
                )

                Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                    FilterChip(
                        selected = !useTokenMode,
                        onClick = { useTokenMode = false },
                        label = { Text("6 位配对码") }
                    )
                    FilterChip(
                        selected = useTokenMode,
                        onClick = { useTokenMode = true },
                        label = { Text("访问令牌") }
                    )
                }

                if (!useTokenMode) {
                    OutlinedTextField(
                        value = pairingCode,
                        onValueChange = { pairingCode = it },
                        label = { Text("一次性配对码") },
                        placeholder = { Text("123-456") },
                        singleLine = true,
                        modifier = Modifier.fillMaxWidth()
                    )
                } else {
                    OutlinedTextField(
                        value = accessToken,
                        onValueChange = { accessToken = it },
                        label = { Text("访问令牌") },
                        singleLine = true,
                        modifier = Modifier.fillMaxWidth()
                    )
                }

                OutlinedTextField(
                    value = hostAlias,
                    onValueChange = { hostAlias = it },
                    label = { Text("主机别名（可选，如 办公室 PC）") },
                    singleLine = true,
                    modifier = Modifier.fillMaxWidth()
                )

                Button(
                    onClick = {
                        onPairManual(
                            hostUrl,
                            if (!useTokenMode) pairingCode else "",
                            if (useTokenMode) accessToken else "",
                            hostAlias
                        )
                    },
                    enabled = !pairingBusy && hostUrl.isNotBlank() &&
                        (if (!useTokenMode) pairingCode.isNotBlank() else accessToken.isNotBlank()),
                    shape = RoundedCornerShape(14.dp),
                    modifier = Modifier.fillMaxWidth()
                ) {
                    if (pairingBusy) {
                        CircularProgressIndicator(
                            modifier = Modifier.size(16.dp),
                            strokeWidth = 2.dp,
                            color = MaterialTheme.colorScheme.onPrimary
                        )
                        Spacer(Modifier.width(8.dp))
                    }
                    Text("验证并连接")
                }
            }
        }
    }
}
