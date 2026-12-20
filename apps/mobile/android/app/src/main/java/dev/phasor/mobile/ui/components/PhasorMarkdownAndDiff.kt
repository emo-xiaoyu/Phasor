package dev.phasor.mobile.ui.components

import android.annotation.SuppressLint
import android.webkit.WebSettings
import android.webkit.WebView
import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.horizontalScroll
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.selection.SelectionContainer
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.rounded.AutoAwesome
import androidx.compose.material.icons.rounded.Check
import androidx.compose.material.icons.rounded.Close
import androidx.compose.material.icons.rounded.ContentCopy
import androidx.compose.material.icons.rounded.ExpandLess
import androidx.compose.material.icons.rounded.ExpandMore
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.hapticfeedback.HapticFeedbackType
import androidx.compose.ui.platform.LocalClipboardManager
import androidx.compose.ui.platform.LocalHapticFeedback
import androidx.compose.ui.text.AnnotatedString
import androidx.compose.ui.text.SpanStyle
import androidx.compose.ui.text.buildAnnotatedString
import androidx.compose.ui.text.font.FontFamily
import androidx.compose.ui.text.font.FontStyle
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextDecoration
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.text.withStyle
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.compose.ui.viewinterop.AndroidView
import dev.phasor.mobile.model.DiffResponse
import dev.phasor.mobile.ui.theme.PhasorColors
import kotlinx.coroutines.delay

private sealed interface MarkdownSegment {
    data class Prose(val text: String) : MarkdownSegment
    data class CodeFence(val language: String, val code: String) : MarkdownSegment
}

private val codeFenceRegex = Regex("```([a-zA-Z0-9_+.-]*)\\s*\\n?([\\s\\S]*?)```")

private fun splitMarkdownSegments(raw: String): List<MarkdownSegment> {
    if (!raw.contains("```")) {
        return listOf(MarkdownSegment.Prose(raw))
    }
    val segments = mutableListOf<MarkdownSegment>()
    var cursor = 0
    for (match in codeFenceRegex.findAll(raw)) {
        if (match.range.first > cursor) {
            val prose = raw.substring(cursor, match.range.first).trim('\n')
            if (prose.isNotBlank()) {
                segments.add(MarkdownSegment.Prose(prose))
            }
        }
        val lang = match.groupValues[1].trim().lowercase()
        val code = match.groupValues[2].trimEnd('\n', '\r')
        segments.add(MarkdownSegment.CodeFence(language = lang, code = code))
        cursor = match.range.last + 1
    }
    if (cursor < raw.length) {
        val tail = raw.substring(cursor).trim('\n')
        if (tail.isNotBlank()) {
            segments.add(MarkdownSegment.Prose(tail))
        }
    }
    return segments.ifEmpty { listOf(MarkdownSegment.Prose(raw)) }
}

private fun isHtmlPreviewFence(language: String, code: String): Boolean {
    if (language == "html-preview") return true
    if (language == "html") {
        val lower = code.lowercase()
        return lower.contains("<!doctype html") || lower.contains("<html") || lower.contains("<svg")
    }
    return false
}

private val inlineTokenRegex =
    Regex("(`[^`]+`|\\*\\*[^*]+\\*\\*|\\*[^*\\n]+\\*|\\[([^\\]]+)\\]\\(([^)]+)\\))")

private fun buildStyledInlineMarkdown(
    line: String,
    codeBg: Color,
    codeFg: Color,
    linkColor: Color
): AnnotatedString = buildAnnotatedString {
    var cursor = 0
    for (match in inlineTokenRegex.findAll(line)) {
        if (match.range.first > cursor) {
            append(line.substring(cursor, match.range.first))
        }
        val token = match.value
        when {
            token.startsWith("`") && token.endsWith("`") && token.length >= 2 -> {
                withStyle(
                    SpanStyle(
                        fontFamily = FontFamily.Monospace,
                        fontSize = 12.5.sp,
                        background = codeBg,
                        color = codeFg,
                        fontWeight = FontWeight.Medium
                    )
                ) {
                    append(" ${token.substring(1, token.length - 1)} ")
                }
            }

            token.startsWith("**") && token.endsWith("**") && token.length >= 4 -> {
                withStyle(SpanStyle(fontWeight = FontWeight.Bold)) {
                    append(token.substring(2, token.length - 2))
                }
            }

            token.startsWith("*") && token.endsWith("*") && token.length >= 2 -> {
                withStyle(SpanStyle(fontStyle = FontStyle.Italic)) {
                    append(token.substring(1, token.length - 1))
                }
            }

            token.startsWith("[") -> {
                val label = match.groupValues[2]
                withStyle(
                    SpanStyle(
                        color = linkColor,
                        textDecoration = TextDecoration.Underline,
                        fontWeight = FontWeight.Medium
                    )
                ) {
                    append(label)
                }
            }

            else -> append(token)
        }
        cursor = match.range.last + 1
    }
    if (cursor < line.length) {
        append(line.substring(cursor))
    }
}

@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun PhasorMarkdownText(
    content: String,
    modifier: Modifier = Modifier,
    textColor: Color = PhasorColors.InkPrimary
) {
    val segments = remember(content) { splitMarkdownSegments(content) }
    var previewHtml by remember { mutableStateOf<String?>(null) }

    previewHtml?.let { html ->
        HtmlPreviewModalSheet(
            html = html,
            onDismiss = { previewHtml = null }
        )
    }

    SelectionContainer {
        Column(
            modifier = modifier,
            verticalArrangement = Arrangement.spacedBy(8.dp)
        ) {
            segments.forEach { seg ->
                when (seg) {
                    is MarkdownSegment.Prose -> MarkdownProseBlock(
                        prose = seg.text,
                        textColor = textColor
                    )

                    is MarkdownSegment.CodeFence -> MarkdownCodeFenceCard(
                        language = seg.language,
                        code = seg.code,
                        canPreviewHtml = isHtmlPreviewFence(seg.language, seg.code),
                        onOpenHtmlPreview = { previewHtml = seg.code }
                    )
                }
            }
        }
    }
}

@Composable
private fun MarkdownProseBlock(
    prose: String,
    textColor: Color
) {
    val lines = remember(prose) { prose.lines() }
    val codeBg = PhasorColors.M3SurfaceContainerHigh
    val codeFg = PhasorColors.M3Primary
    val linkColor = PhasorColors.SkyAccent

    Column(verticalArrangement = Arrangement.spacedBy(5.dp)) {
        lines.forEach { rawLine ->
            val trimmed = rawLine.trim()
            when {
                trimmed.isEmpty() -> {
                    Spacer(Modifier.height(2.dp))
                }

                trimmed == "---" || trimmed == "***" -> {
                    HorizontalDivider(
                        color = PhasorColors.HairlineBorder,
                        modifier = Modifier.padding(vertical = 4.dp)
                    )
                }

                trimmed.startsWith("### ") || trimmed.startsWith("#### ") -> {
                    val text = trimmed.removePrefix("#### ").removePrefix("### ")
                    Text(
                        text = buildStyledInlineMarkdown(text, codeBg, codeFg, linkColor),
                        color = textColor,
                        fontWeight = FontWeight.Bold,
                        fontSize = 15.sp,
                        lineHeight = 21.sp,
                        modifier = Modifier.padding(top = 3.dp)
                    )
                }

                trimmed.startsWith("## ") -> {
                    val text = trimmed.removePrefix("## ")
                    Text(
                        text = buildStyledInlineMarkdown(text, codeBg, codeFg, linkColor),
                        color = textColor,
                        fontWeight = FontWeight.Bold,
                        fontSize = 16.5.sp,
                        lineHeight = 23.sp,
                        modifier = Modifier.padding(top = 4.dp)
                    )
                }

                trimmed.startsWith("# ") -> {
                    val text = trimmed.removePrefix("# ")
                    Text(
                        text = buildStyledInlineMarkdown(text, codeBg, codeFg, linkColor),
                        color = textColor,
                        fontWeight = FontWeight.Bold,
                        fontSize = 18.sp,
                        lineHeight = 25.sp,
                        modifier = Modifier.padding(top = 4.dp)
                    )
                }

                trimmed.startsWith("> ") -> {
                    Row(
                        modifier = Modifier
                            .fillMaxWidth()
                            .clip(RoundedCornerShape(8.dp))
                            .background(PhasorColors.M3SurfaceContainer.copy(alpha = 0.65f))
                            .padding(horizontal = 10.dp, vertical = 6.dp),
                        horizontalArrangement = Arrangement.spacedBy(8.dp)
                    ) {
                        Box(
                            modifier = Modifier
                                .width(3.dp)
                                .heightIn(min = 18.dp)
                                .clip(RoundedCornerShape(999.dp))
                                .background(PhasorColors.M3Primary)
                        )
                        Text(
                            text = buildStyledInlineMarkdown(
                                trimmed.removePrefix("> "),
                                codeBg,
                                codeFg,
                                linkColor
                            ),
                            color = PhasorColors.InkSecondary,
                            fontSize = 13.5.sp,
                            lineHeight = 19.sp
                        )
                    }
                }

                trimmed.startsWith("- ") || trimmed.startsWith("* ") -> {
                    val body = trimmed.drop(2)
                    Row(
                        horizontalArrangement = Arrangement.spacedBy(7.dp),
                        modifier = Modifier.padding(start = 2.dp)
                    ) {
                        Text(
                            text = "•",
                            color = PhasorColors.M3Primary,
                            fontWeight = FontWeight.Bold,
                            fontSize = 14.5.sp
                        )
                        Text(
                            text = buildStyledInlineMarkdown(body, codeBg, codeFg, linkColor),
                            color = textColor,
                            fontSize = 14.5.sp,
                            lineHeight = 21.sp
                        )
                    }
                }

                Regex("^\\d+\\.\\s+.*").matches(trimmed) -> {
                    val prefix = trimmed.substringBefore(". ") + "."
                    val body = trimmed.substringAfter(". ")
                    Row(
                        horizontalArrangement = Arrangement.spacedBy(6.dp),
                        modifier = Modifier.padding(start = 2.dp)
                    ) {
                        Text(
                            text = prefix,
                            color = PhasorColors.M3Primary,
                            fontWeight = FontWeight.SemiBold,
                            fontSize = 13.5.sp
                        )
                        Text(
                            text = buildStyledInlineMarkdown(body, codeBg, codeFg, linkColor),
                            color = textColor,
                            fontSize = 14.5.sp,
                            lineHeight = 21.sp
                        )
                    }
                }

                else -> {
                    Text(
                        text = buildStyledInlineMarkdown(rawLine, codeBg, codeFg, linkColor),
                        color = textColor,
                        fontSize = 14.5.sp,
                        lineHeight = 21.sp
                    )
                }
            }
        }
    }
}

@Composable
private fun MarkdownCodeFenceCard(
    language: String,
    code: String,
    canPreviewHtml: Boolean,
    onOpenHtmlPreview: () -> Unit
) {
    val clipboard = LocalClipboardManager.current
    val haptics = LocalHapticFeedback.current
    var copied by remember { mutableStateOf(false) }

    LaunchedEffect(copied) {
        if (copied) {
            delay(1800)
            copied = false
        }
    }

    Surface(
        color = PhasorColors.PorcelainCanvas,
        shape = RoundedCornerShape(14.dp),
        border = BorderStroke(1.dp, PhasorColors.M3OutlineSoft),
        modifier = Modifier.fillMaxWidth()
    ) {
        Column {
            Row(
                modifier = Modifier
                    .fillMaxWidth()
                    .background(PhasorColors.M3SurfaceContainer)
                    .padding(horizontal = 10.dp, vertical = 6.dp),
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.SpaceBetween
            ) {
                Text(
                    text = language.ifBlank { "code" },
                    style = MaterialTheme.typography.labelSmall,
                    color = PhasorColors.InkSecondary
                )
                Row(
                    verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.spacedBy(6.dp)
                ) {
                    if (canPreviewHtml) {
                        Surface(
                            onClick = onOpenHtmlPreview,
                            color = PhasorColors.M3PrimaryContainer,
                            shape = RoundedCornerShape(999.dp)
                        ) {
                            Row(
                                verticalAlignment = Alignment.CenterVertically,
                                horizontalArrangement = Arrangement.spacedBy(4.dp),
                                modifier = Modifier.padding(horizontal = 8.dp, vertical = 3.dp)
                            ) {
                                Icon(
                                    Icons.Rounded.AutoAwesome,
                                    contentDescription = null,
                                    tint = PhasorColors.M3Primary,
                                    modifier = Modifier.size(12.dp)
                                )
                                Text(
                                    text = "交互预览",
                                    fontSize = 11.sp,
                                    fontWeight = FontWeight.SemiBold,
                                    color = PhasorColors.M3OnPrimaryContainer
                                )
                            }
                        }
                    }

                    Surface(
                        onClick = {
                            clipboard.setText(AnnotatedString(code))
                            haptics.performHapticFeedback(HapticFeedbackType.TextHandleMove)
                            copied = true
                        },
                        color = PhasorColors.CardWhite,
                        shape = RoundedCornerShape(999.dp),
                        border = BorderStroke(1.dp, PhasorColors.M3OutlineSoft)
                    ) {
                        Row(
                            verticalAlignment = Alignment.CenterVertically,
                            horizontalArrangement = Arrangement.spacedBy(4.dp),
                            modifier = Modifier.padding(horizontal = 8.dp, vertical = 3.dp)
                        ) {
                            Icon(
                                imageVector = if (copied) Icons.Rounded.Check else Icons.Rounded.ContentCopy,
                                contentDescription = "复制代码",
                                tint = if (copied) PhasorColors.Emerald else PhasorColors.InkSecondary,
                                modifier = Modifier.size(12.dp)
                            )
                            Text(
                                text = if (copied) "已复制" else "复制",
                                fontSize = 11.sp,
                                color = if (copied) PhasorColors.Emerald else PhasorColors.InkSecondary
                            )
                        }
                    }
                }
            }

            Box(
                modifier = Modifier
                    .fillMaxWidth()
                    .horizontalScroll(rememberScrollState())
                    .padding(horizontal = 12.dp, vertical = 10.dp)
            ) {
                Text(
                    text = code,
                    fontFamily = FontFamily.Monospace,
                    fontSize = 12.sp,
                    lineHeight = 17.5.sp,
                    color = PhasorColors.InkPrimary
                )
            }
        }
    }
}

@SuppressLint("SetJavaScriptEnabled")
@OptIn(ExperimentalMaterial3Api::class)
@Composable
private fun HtmlPreviewModalSheet(
    html: String,
    onDismiss: () -> Unit
) {
    ModalBottomSheet(
        onDismissRequest = onDismiss,
        containerColor = PhasorColors.CardWhite,
        shape = RoundedCornerShape(topStart = 26.dp, topEnd = 26.dp)
    ) {
        Column(
            modifier = Modifier
                .fillMaxWidth()
                .heightIn(min = 420.dp, max = 680.dp)
                .navigationBarsPadding()
        ) {
            Row(
                modifier = Modifier
                    .fillMaxWidth()
                    .padding(horizontal = 18.dp, vertical = 8.dp),
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.SpaceBetween
            ) {
                Row(
                    verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.spacedBy(8.dp)
                ) {
                    Icon(
                        Icons.Rounded.AutoAwesome,
                        contentDescription = null,
                        tint = PhasorColors.M3Primary,
                        modifier = Modifier.size(18.dp)
                    )
                    Text("Phasor 实时交互预览", style = MaterialTheme.typography.titleMedium)
                }
                IconButton(onClick = onDismiss) {
                    Icon(Icons.Rounded.Close, contentDescription = "关闭")
                }
            }
            HorizontalDivider(color = PhasorColors.HairlineBorder)
            AndroidView(
                modifier = Modifier
                    .fillMaxWidth()
                    .weight(1f),
                factory = { ctx ->
                    WebView(ctx).apply {
                        settings.javaScriptEnabled = true
                        settings.domStorageEnabled = false
                        settings.allowFileAccess = false
                        settings.allowContentAccess = false
                        settings.mixedContentMode = WebSettings.MIXED_CONTENT_NEVER_ALLOW
                        loadDataWithBaseURL("about:blank", html, "text/html", "UTF-8", null)
                    }
                },
                update = { webView ->
                    webView.loadDataWithBaseURL("about:blank", html, "text/html", "UTF-8", null)
                }
            )
        }
    }
}

// ============================================================================
// Structured Collapsible Per-File Git Diff Viewer
// ============================================================================

private data class DiffLineRow(
    val kind: Char, // '+', '-', '@', ' '
    val oldLine: Int?,
    val newLine: Int?,
    val text: String
)

private data class ParsedFileDiff(
    val filePath: String,
    val additions: Int,
    val deletions: Int,
    val rows: List<DiffLineRow>
)

private val hunkHeaderRegex = Regex("^@@\\s+-(\\d+)(?:,\\d+)?\\s+\\+(\\d+)(?:,\\d+)?\\s+@@(.*)")

private fun parseUnifiedDiffByFile(diffText: String, fallbackFiles: List<String>): List<ParsedFileDiff> {
    if (diffText.isBlank()) {
        return fallbackFiles.map { ParsedFileDiff(it, 0, 0, emptyList()) }
    }
    val files = mutableListOf<ParsedFileDiff>()
    var currentPath: String? = null
    var addCount = 0
    var delCount = 0
    var oldLine = 0
    var newLine = 0
    val currentRows = mutableListOf<DiffLineRow>()

    fun flushCurrent() {
        val path = currentPath ?: return
        files.add(
            ParsedFileDiff(
                filePath = path,
                additions = addCount,
                deletions = delCount,
                rows = currentRows.take(500)
            )
        )
        currentPath = null
        addCount = 0
        delCount = 0
        currentRows.clear()
    }

    for (line in diffText.lines()) {
        when {
            line.startsWith("diff --git ") -> {
                flushCurrent()
                currentPath = line.substringAfter(" b/", line.substringAfter("diff --git ")).trim()
            }

            line.startsWith("+++ b/") -> {
                currentPath = line.removePrefix("+++ b/").trim()
            }

            line.startsWith("--- ") || line.startsWith("index ") || line.startsWith("new file ") || line.startsWith("deleted file ") -> {
                // metadata line
            }

            line.startsWith("@@") -> {
                if (currentPath == null) currentPath = fallbackFiles.firstOrNull() ?: "changes.patch"
                val m = hunkHeaderRegex.find(line)
                if (m != null) {
                    oldLine = m.groupValues[1].toIntOrNull() ?: 1
                    newLine = m.groupValues[2].toIntOrNull() ?: 1
                }
                currentRows.add(DiffLineRow('@', null, null, line))
            }

            line.startsWith("+") && !line.startsWith("+++") -> {
                if (currentPath == null) currentPath = fallbackFiles.firstOrNull() ?: "changes.patch"
                addCount += 1
                currentRows.add(DiffLineRow('+', null, newLine, line))
                newLine += 1
            }

            line.startsWith("-") && !line.startsWith("---") -> {
                if (currentPath == null) currentPath = fallbackFiles.firstOrNull() ?: "changes.patch"
                delCount += 1
                currentRows.add(DiffLineRow('-', oldLine, null, line))
                oldLine += 1
            }

            currentPath != null -> {
                currentRows.add(DiffLineRow(' ', oldLine.takeIf { it > 0 }, newLine.takeIf { it > 0 }, line))
                if (oldLine > 0) oldLine += 1
                if (newLine > 0) newLine += 1
            }
        }
    }
    flushCurrent()
    return files
}

@Composable
fun StructuredDiffViewer(diff: DiffResponse?) {
    if (diff == null || (diff.diff.isBlank() && diff.changedFiles.isEmpty())) {
        Box(modifier = Modifier.fillMaxSize(), contentAlignment = Alignment.Center) {
            Text("当前工作区暂无代码变更", style = MaterialTheme.typography.bodySmall)
        }
        return
    }

    val parsedFiles = remember(diff.diff, diff.changedFiles) {
        parseUnifiedDiffByFile(diff.diff, diff.changedFiles)
    }
    val totalAdditions = remember(parsedFiles) { parsedFiles.sumOf { it.additions } }
    val totalDeletions = remember(parsedFiles) { parsedFiles.sumOf { it.deletions } }
    val collapsedPaths = remember { mutableStateMapOf<String, Boolean>() }

    LazyColumn(
        modifier = Modifier.fillMaxSize(),
        verticalArrangement = Arrangement.spacedBy(10.dp),
        contentPadding = PaddingValues(bottom = 18.dp)
    ) {
        item(key = "diff_overview") {
            Surface(
                color = PhasorColors.PorcelainCanvas,
                shape = RoundedCornerShape(16.dp),
                border = BorderStroke(1.dp, PhasorColors.M3OutlineSoft),
                modifier = Modifier.fillMaxWidth()
            ) {
                Row(
                    modifier = Modifier
                        .fillMaxWidth()
                        .padding(horizontal = 14.dp, vertical = 10.dp),
                    verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.SpaceBetween
                ) {
                    Column(modifier = Modifier.weight(1f)) {
                        Text(
                            text = "${diff.branchName.ifBlank { "当前工作区" }} · ${parsedFiles.size} 个修改文件",
                            style = MaterialTheme.typography.labelMedium
                        )
                        if (diff.worktreePath.isNotBlank()) {
                            Text(
                                text = diff.worktreePath,
                                style = MaterialTheme.typography.labelSmall,
                                color = PhasorColors.InkMuted,
                                maxLines = 1,
                                overflow = TextOverflow.Ellipsis
                            )
                        }
                    }
                    Row(horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                        Surface(color = PhasorColors.DiffAddBg, shape = RoundedCornerShape(999.dp)) {
                            Text(
                                text = "+$totalAdditions",
                                color = PhasorColors.DiffAddText,
                                style = MaterialTheme.typography.labelSmall,
                                modifier = Modifier.padding(horizontal = 8.dp, vertical = 3.dp)
                            )
                        }
                        Surface(color = PhasorColors.DiffDelBg, shape = RoundedCornerShape(999.dp)) {
                            Text(
                                text = "-$totalDeletions",
                                color = PhasorColors.DiffDelText,
                                style = MaterialTheme.typography.labelSmall,
                                modifier = Modifier.padding(horizontal = 8.dp, vertical = 3.dp)
                            )
                        }
                    }
                }
            }
        }

        items(parsedFiles, key = { it.filePath }) { file ->
            val collapsed = collapsedPaths[file.filePath] ?: false
            val baseName = file.filePath.substringAfterLast('/')
            val parentDir = file.filePath.substringBeforeLast('/', "")

            Surface(
                color = PhasorColors.CardWhite,
                shape = RoundedCornerShape(16.dp),
                border = BorderStroke(1.dp, PhasorColors.M3OutlineSoft),
                modifier = Modifier.fillMaxWidth()
            ) {
                Column {
                    Row(
                        modifier = Modifier
                            .fillMaxWidth()
                            .clickable { collapsedPaths[file.filePath] = !collapsed }
                            .background(PhasorColors.M3SurfaceContainer.copy(alpha = 0.6f))
                            .padding(horizontal = 12.dp, vertical = 9.dp),
                        verticalAlignment = Alignment.CenterVertically,
                        horizontalArrangement = Arrangement.spacedBy(8.dp)
                    ) {
                        Column(modifier = Modifier.weight(1f)) {
                            Text(
                                text = baseName,
                                style = MaterialTheme.typography.labelMedium,
                                maxLines = 1,
                                overflow = TextOverflow.Ellipsis
                            )
                            if (parentDir.isNotBlank()) {
                                Text(
                                    text = parentDir,
                                    style = MaterialTheme.typography.labelSmall,
                                    color = PhasorColors.InkMuted,
                                    maxLines = 1,
                                    overflow = TextOverflow.Ellipsis
                                )
                            }
                        }

                        if (file.additions > 0) {
                            Text(
                                text = "+${file.additions}",
                                color = PhasorColors.DiffAddText,
                                style = MaterialTheme.typography.labelSmall
                            )
                        }
                        if (file.deletions > 0) {
                            Text(
                                text = "-${file.deletions}",
                                color = PhasorColors.DiffDelText,
                                style = MaterialTheme.typography.labelSmall
                            )
                        }

                        Icon(
                            imageVector = if (collapsed) Icons.Rounded.ExpandMore else Icons.Rounded.ExpandLess,
                            contentDescription = null,
                            tint = PhasorColors.InkSecondary,
                            modifier = Modifier.size(18.dp)
                        )
                    }

                    if (!collapsed && file.rows.isNotEmpty()) {
                        Box(
                            modifier = Modifier
                                .fillMaxWidth()
                                .horizontalScroll(rememberScrollState())
                        ) {
                            Column(modifier = Modifier.padding(vertical = 4.dp)) {
                                file.rows.forEach { row ->
                                    val (bg, fg) = when (row.kind) {
                                        '@' -> PhasorColors.DiffHunkBg to PhasorColors.DiffHunkText
                                        '+' -> PhasorColors.DiffAddBg to PhasorColors.DiffAddText
                                        '-' -> PhasorColors.DiffDelBg to PhasorColors.DiffDelText
                                        else -> Color.Transparent to PhasorColors.InkSecondary
                                    }
                                    val gutter = when (row.kind) {
                                        '@' -> "   @@ "
                                        '+' -> " +${(row.newLine ?: 0).toString().padStart(3, ' ')} "
                                        '-' -> " -${(row.oldLine ?: 0).toString().padStart(3, ' ')} "
                                        else -> "  ${(row.newLine ?: row.oldLine ?: 0).toString().padStart(3, ' ')} "
                                    }
                                    Row(
                                        modifier = Modifier
                                            .background(bg)
                                            .padding(horizontal = 8.dp, vertical = 1.dp)
                                    ) {
                                        Text(
                                            text = gutter,
                                            color = PhasorColors.InkMuted,
                                            fontFamily = FontFamily.Monospace,
                                            fontSize = 11.sp,
                                            lineHeight = 16.sp
                                        )
                                        Text(
                                            text = row.text.ifEmpty { " " },
                                            color = fg,
                                            fontFamily = FontFamily.Monospace,
                                            fontSize = 11.5.sp,
                                            lineHeight = 16.sp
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
}
