import SwiftUI
import UIKit
import WebKit

// MARK: - Structured SwiftUI Markdown & Sandboxed HTML Preview

private enum SwiftMarkdownSegment: Identifiable {
    case prose(id: Int, text: String)
    case codeFence(id: Int, language: String, code: String)

    var id: Int {
        switch self {
        case .prose(let id, _): return id
        case .codeFence(let id, _, _): return id
        }
    }
}

private func splitSwiftMarkdownSegments(_ raw: String) -> [SwiftMarkdownSegment] {
    guard raw.contains("```"),
          let regex = try? NSRegularExpression(pattern: "```([a-zA-Z0-9_+.-]*)\\s*\\n?([\\s\\S]*?)```", options: [])
    else {
        return [.prose(id: 0, text: raw)]
    }

    let ns = raw as NSString
    let matches = regex.matches(in: raw, options: [], range: NSRange(location: 0, length: ns.length))
    if matches.isEmpty {
        return [.prose(id: 0, text: raw)]
    }

    var result: [SwiftMarkdownSegment] = []
    var cursor = 0
    var nextId = 0

    for match in matches {
        if match.range.location > cursor {
            let before = ns.substring(with: NSRange(location: cursor, length: match.range.location - cursor))
                .trimmingCharacters(in: .newlines)
            if !before.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty {
                result.append(.prose(id: nextId, text: before))
                nextId += 1
            }
        }
        let lang = ns.substring(with: match.range(at: 1)).trimmingCharacters(in: .whitespacesAndNewlines).lowercased()
        let code = ns.substring(with: match.range(at: 2)).trimmingCharacters(in: CharacterSet.newlines)
        result.append(.codeFence(id: nextId, language: lang, code: code))
        nextId += 1
        cursor = match.range.location + match.range.length
    }

    if cursor < ns.length {
        let tail = ns.substring(from: cursor).trimmingCharacters(in: .newlines)
        if !tail.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty {
            result.append(.prose(id: nextId, text: tail))
        }
    }

    return result.isEmpty ? [.prose(id: 0, text: raw)] : result
}

private func isPreviewableHtmlFence(language: String, code: String) -> Bool {
    if language == "html-preview" { return true }
    if language == "html" {
        let lower = code.lowercased()
        return lower.contains("<!doctype html") || lower.contains("<html") || lower.contains("<svg")
    }
    return false
}

private struct HtmlPreviewPayload: Identifiable {
    let id = UUID()
    let html: String
}

struct PhasorMarkdownView: View {
    let content: String
    var textColor: Color = PhasorPorcelain.inkPrimary

    @State private var previewPayload: HtmlPreviewPayload?

    private var segments: [SwiftMarkdownSegment] {
        splitSwiftMarkdownSegments(content)
    }

    var body: some View {
        VStack(alignment: .leading, spacing: 8) {
            ForEach(segments) { segment in
                switch segment {
                case .prose(_, let text):
                    SwiftMarkdownProseView(prose: text, textColor: textColor)
                case .codeFence(_, let lang, let code):
                    SwiftCodeFenceCard(
                        language: lang,
                        code: code,
                        canPreview: isPreviewableHtmlFence(language: lang, code: code),
                        onOpenPreview: {
                            previewPayload = HtmlPreviewPayload(html: code)
                        }
                    )
                }
            }
        }
        .textSelection(.enabled)
        .sheet(item: $previewPayload) { item in
            SandboxedHtmlPreviewSheet(html: item.html)
        }
    }
}

private struct SwiftMarkdownProseView: View {
    let prose: String
    let textColor: Color

    private var lines: [String] {
        prose.components(separatedBy: .newlines)
    }

    private func inlineAttributed(_ raw: String) -> AttributedString {
        if let attr = try? AttributedString(
            markdown: raw,
            options: AttributedString.MarkdownParsingOptions(interpretedSyntax: .inlineOnlyPreservingWhitespace)
        ) {
            return attr
        }
        return AttributedString(raw)
    }

    var body: some View {
        VStack(alignment: .leading, spacing: 5) {
            ForEach(Array(lines.enumerated()), id: \.offset) { _, rawLine in
                let trimmed = rawLine.trimmingCharacters(in: .whitespaces)
                if trimmed.isEmpty {
                    Spacer().frame(height: 2)
                } else if trimmed == "---" || trimmed == "***" {
                    Divider().padding(.vertical, 3)
                } else if trimmed.hasPrefix("#### ") || trimmed.hasPrefix("### ") {
                    let text = trimmed.hasPrefix("#### ")
                        ? String(trimmed.dropFirst(5))
                        : String(trimmed.dropFirst(4))
                    Text(inlineAttributed(text))
                        .font(.subheadline.weight(.bold))
                        .foregroundStyle(textColor)
                        .padding(.top, 2)
                } else if trimmed.hasPrefix("## ") {
                    Text(inlineAttributed(String(trimmed.dropFirst(3))))
                        .font(.headline.weight(.bold))
                        .foregroundStyle(textColor)
                        .padding(.top, 3)
                } else if trimmed.hasPrefix("# ") {
                    Text(inlineAttributed(String(trimmed.dropFirst(2))))
                        .font(.title3.weight(.bold))
                        .foregroundStyle(textColor)
                        .padding(.top, 3)
                } else if trimmed.hasPrefix("> ") {
                    HStack(alignment: .top, spacing: 8) {
                        RoundedRectangle(cornerRadius: 2)
                            .fill(PhasorPorcelain.appleBlue)
                            .frame(width: 3)
                        Text(inlineAttributed(String(trimmed.dropFirst(2))))
                            .font(.footnote)
                            .foregroundStyle(PhasorPorcelain.inkSecondary)
                    }
                    .padding(.horizontal, 10)
                    .padding(.vertical, 6)
                    .frame(maxWidth: .infinity, alignment: .leading)
                    .background(PhasorPorcelain.surfaceMuted.opacity(0.75), in: RoundedRectangle(cornerRadius: 8, style: .continuous))
                } else if trimmed.hasPrefix("- ") || trimmed.hasPrefix("* ") {
                    HStack(alignment: .top, spacing: 7) {
                        Text("•")
                            .font(.subheadline.weight(.bold))
                            .foregroundStyle(PhasorPorcelain.appleBlue)
                        Text(inlineAttributed(String(trimmed.dropFirst(2))))
                            .font(.subheadline)
                            .foregroundStyle(textColor)
                    }
                } else if let dotRange = trimmed.range(of: "^\\d+\\.\\s+", options: .regularExpression) {
                    let prefix = String(trimmed[dotRange]).trimmingCharacters(in: .whitespaces)
                    let bodyText = String(trimmed[dotRange.upperBound...])
                    HStack(alignment: .top, spacing: 6) {
                        Text(prefix)
                            .font(.footnote.weight(.semibold))
                            .foregroundStyle(PhasorPorcelain.appleBlue)
                        Text(inlineAttributed(bodyText))
                            .font(.subheadline)
                            .foregroundStyle(textColor)
                    }
                } else {
                    Text(inlineAttributed(rawLine))
                        .font(.subheadline)
                        .foregroundStyle(textColor)
                }
            }
        }
    }
}

private struct SwiftCodeFenceCard: View {
    let language: String
    let code: String
    let canPreview: Bool
    let onOpenPreview: () -> Void

    @State private var copied = false

    var body: some View {
        VStack(alignment: .leading, spacing: 0) {
            HStack {
                Text(language.isEmpty ? "code" : language)
                    .font(.caption2.monospaced().weight(.medium))
                    .foregroundStyle(PhasorPorcelain.inkSecondary)

                Spacer()

                if canPreview {
                    Button(action: onOpenPreview) {
                        HStack(spacing: 4) {
                            Image(systemName: "sparkles")
                                .font(.system(size: 10, weight: .semibold))
                            Text("交互预览")
                                .font(.caption2.weight(.semibold))
                        }
                        .foregroundStyle(PhasorPorcelain.appleBlue)
                        .padding(.horizontal, 8)
                        .padding(.vertical, 3.5)
                        .background(PhasorPorcelain.appleBlueSoft, in: Capsule())
                    }
                    .buttonStyle(.plain)
                }

                Button {
                    UIPasteboard.general.string = code
                    UIImpactFeedbackGenerator(style: .light).impactOccurred()
                    copied = true
                    DispatchQueue.main.asyncAfter(deadline: .now() + 1.8) {
                        copied = false
                    }
                } label: {
                    HStack(spacing: 4) {
                        Image(systemName: copied ? "checkmark" : "doc.on.doc")
                            .font(.system(size: 10, weight: .semibold))
                        Text(copied ? "已复制" : "复制")
                            .font(.caption2.weight(.medium))
                    }
                    .foregroundStyle(copied ? PhasorPorcelain.emerald : PhasorPorcelain.inkSecondary)
                    .padding(.horizontal, 8)
                    .padding(.vertical, 3.5)
                    .background(PhasorPorcelain.card, in: Capsule())
                    .overlay(Capsule().stroke(PhasorPorcelain.hairline, lineWidth: 0.8))
                }
                .buttonStyle(.plain)
            }
            .padding(.horizontal, 10)
            .padding(.vertical, 6)
            .background(PhasorPorcelain.surfaceMuted)

            ScrollView(.horizontal, showsIndicators: true) {
                Text(code)
                    .font(.system(size: 12, design: .monospaced))
                    .foregroundStyle(PhasorPorcelain.inkPrimary)
                    .padding(.horizontal, 12)
                    .padding(.vertical, 10)
            }
        }
        .background(PhasorPorcelain.canvas, in: RoundedRectangle(cornerRadius: 12, style: .continuous))
        .overlay(
            RoundedRectangle(cornerRadius: 12, style: .continuous)
                .stroke(PhasorPorcelain.hairline, lineWidth: 0.9)
        )
    }
}

private struct SandboxedWebViewRepresentable: UIViewRepresentable {
    let html: String

    func makeUIView(context: Context) -> WKWebView {
        let config = WKWebViewConfiguration()
        config.websiteDataStore = .nonPersistent()
        let prefs = WKWebpagePreferences()
        prefs.allowsContentJavaScript = true
        config.defaultWebpagePreferences = prefs
        let webView = WKWebView(frame: .zero, configuration: config)
        webView.isOpaque = false
        webView.backgroundColor = .clear
        webView.loadHTMLString(html, baseURL: nil)
        return webView
    }

    func updateUIView(_ uiView: WKWebView, context: Context) {
        uiView.loadHTMLString(html, baseURL: nil)
    }
}

private struct SandboxedHtmlPreviewSheet: View {
    @Environment(\.dismiss) private var dismiss
    let html: String

    var body: some View {
        NavigationStack {
            SandboxedWebViewRepresentable(html: html)
                .background(PhasorPorcelain.card.ignoresSafeArea())
                .navigationTitle("Phasor 实时交互预览")
                .navigationBarTitleDisplayMode(.inline)
                .toolbar {
                    ToolbarItem(placement: .confirmationAction) {
                        Button("关闭") { dismiss() }
                    }
                }
        }
        .presentationDetents([.medium, .large])
        .presentationDragIndicator(.visible)
    }
}

// MARK: - Collapsible Per-File Structured Git Diff Viewer

private struct SwiftDiffRow: Identifiable {
    let id: Int
    let kind: Character // '+', '-', '@', ' '
    let oldLine: Int?
    let newLine: Int?
    let text: String
}

private struct ParsedSwiftFileDiff: Identifiable {
    let filePath: String
    let additions: Int
    let deletions: Int
    let rows: [SwiftDiffRow]

    var id: String { filePath }
}

private func parseSwiftUnifiedDiff(diffText: String, fallbackFiles: [String]) -> [ParsedSwiftFileDiff] {
    if diffText.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty {
        return fallbackFiles.map { ParsedSwiftFileDiff(filePath: $0, additions: 0, deletions: 0, rows: []) }
    }

    let hunkRegex = try? NSRegularExpression(pattern: "^@@\\s+-(\\d+)(?:,\\d+)?\\s+\\+(\\d+)(?:,\\d+)?\\s+@@", options: [])
    var files: [ParsedSwiftFileDiff] = []
    var currentPath: String?
    var addCount = 0
    var delCount = 0
    var oldLine = 0
    var newLine = 0
    var currentRows: [SwiftDiffRow] = []
    var rowId = 0

    func flush() {
        guard let path = currentPath else { return }
        files.append(
            ParsedSwiftFileDiff(
                filePath: path,
                additions: addCount,
                deletions: delCount,
                rows: Array(currentRows.prefix(500))
            )
        )
        currentPath = nil
        addCount = 0
        delCount = 0
        currentRows.removeAll()
    }

    for line in diffText.components(separatedBy: .newlines) {
        if line.hasPrefix("diff --git ") {
            flush()
            if let bRange = line.range(of: " b/") {
                currentPath = String(line[bRange.upperBound...]).trimmingCharacters(in: .whitespaces)
            } else {
                currentPath = String(line.dropFirst("diff --git ".count)).trimmingCharacters(in: .whitespaces)
            }
        } else if line.hasPrefix("+++ b/") {
            currentPath = String(line.dropFirst("+++ b/".count)).trimmingCharacters(in: .whitespaces)
        } else if line.hasPrefix("--- ") || line.hasPrefix("index ") || line.hasPrefix("new file ") || line.hasPrefix("deleted file ") {
            continue
        } else if line.hasPrefix("@@") {
            if currentPath == nil { currentPath = fallbackFiles.first ?? "changes.patch" }
            let ns = line as NSString
            if let match = hunkRegex?.firstMatch(in: line, options: [], range: NSRange(location: 0, length: ns.length)) {
                oldLine = Int(ns.substring(with: match.range(at: 1))) ?? 1
                newLine = Int(ns.substring(with: match.range(at: 2))) ?? 1
            }
            currentRows.append(SwiftDiffRow(id: rowId, kind: "@", oldLine: nil, newLine: nil, text: line))
            rowId += 1
        } else if line.hasPrefix("+") && !line.hasPrefix("+++") {
            if currentPath == nil { currentPath = fallbackFiles.first ?? "changes.patch" }
            addCount += 1
            currentRows.append(SwiftDiffRow(id: rowId, kind: "+", oldLine: nil, newLine: newLine, text: line))
            rowId += 1
            newLine += 1
        } else if line.hasPrefix("-") && !line.hasPrefix("---") {
            if currentPath == nil { currentPath = fallbackFiles.first ?? "changes.patch" }
            delCount += 1
            currentRows.append(SwiftDiffRow(id: rowId, kind: "-", oldLine: oldLine, newLine: nil, text: line))
            rowId += 1
            oldLine += 1
        } else if currentPath != nil {
            currentRows.append(
                SwiftDiffRow(
                    id: rowId,
                    kind: " ",
                    oldLine: oldLine > 0 ? oldLine : nil,
                    newLine: newLine > 0 ? newLine : nil,
                    text: line
                )
            )
            rowId += 1
            if oldLine > 0 { oldLine += 1 }
            if newLine > 0 { newLine += 1 }
        }
    }
    flush()
    return files
}

struct StructuredDiffContentView: View {
    let diff: DiffResponse?
    @State private var collapsedPaths: Set<String> = []

    var body: some View {
        if let diff, (!diff.diff.isEmpty || !diff.changedFiles.isEmpty) {
            let parsedFiles = parseSwiftUnifiedDiff(diffText: diff.diff, fallbackFiles: diff.changedFiles)
            let totalAdd = parsedFiles.reduce(0) { $0 + $1.additions }
            let totalDel = parsedFiles.reduce(0) { $0 + $1.deletions }

            ScrollView {
                LazyVStack(alignment: .leading, spacing: 10) {
                    HStack {
                        VStack(alignment: .leading, spacing: 2) {
                            Text("\(diff.branchName ?? "工作区") · \(parsedFiles.count) 个修改文件")
                                .font(.footnote.weight(.semibold))
                                .foregroundStyle(PhasorPorcelain.inkPrimary)
                            if let wt = diff.worktreePath, !wt.isEmpty {
                                Text(wt)
                                    .font(.caption2.monospaced())
                                    .foregroundStyle(PhasorPorcelain.inkMuted)
                                    .lineLimit(1)
                            }
                        }
                        Spacer()
                        HStack(spacing: 6) {
                            Text("+\(totalAdd)")
                                .font(.caption2.monospaced().weight(.semibold))
                                .foregroundStyle(PhasorPorcelain.emerald)
                                .padding(.horizontal, 8)
                                .padding(.vertical, 3)
                                .background(PhasorPorcelain.emeraldSoft, in: Capsule())
                            Text("-\(totalDel)")
                                .font(.caption2.monospaced().weight(.semibold))
                                .foregroundStyle(PhasorPorcelain.rose)
                                .padding(.horizontal, 8)
                                .padding(.vertical, 3)
                                .background(PhasorPorcelain.roseSoft, in: Capsule())
                        }
                    }
                    .padding(12)
                    .background(PhasorPorcelain.card, in: RoundedRectangle(cornerRadius: 14, style: .continuous))
                    .overlay(RoundedRectangle(cornerRadius: 14, style: .continuous).stroke(PhasorPorcelain.hairline, lineWidth: 0.8))

                    ForEach(parsedFiles) { file in
                        let isCollapsed = collapsedPaths.contains(file.filePath)
                        let parts = file.filePath.split(separator: "/")
                        let baseName = parts.last.map(String.init) ?? file.filePath
                        let dirName = parts.dropLast().joined(separator: "/")

                        VStack(alignment: .leading, spacing: 0) {
                            Button {
                                if isCollapsed {
                                    collapsedPaths.remove(file.filePath)
                                } else {
                                    collapsedPaths.insert(file.filePath)
                                }
                            } label: {
                                HStack(spacing: 8) {
                                    VStack(alignment: .leading, spacing: 1) {
                                        Text(baseName)
                                            .font(.caption.weight(.semibold))
                                            .foregroundStyle(PhasorPorcelain.inkPrimary)
                                            .lineLimit(1)
                                        if !dirName.isEmpty {
                                            Text(dirName)
                                                .font(.caption2.monospaced())
                                                .foregroundStyle(PhasorPorcelain.inkMuted)
                                                .lineLimit(1)
                                        }
                                    }
                                    Spacer()
                                    if file.additions > 0 {
                                        Text("+\(file.additions)")
                                            .font(.caption2.monospaced().weight(.semibold))
                                            .foregroundStyle(PhasorPorcelain.emerald)
                                    }
                                    if file.deletions > 0 {
                                        Text("-\(file.deletions)")
                                            .font(.caption2.monospaced().weight(.semibold))
                                            .foregroundStyle(PhasorPorcelain.rose)
                                    }
                                    Image(systemName: isCollapsed ? "chevron.down" : "chevron.up")
                                        .font(.caption2.weight(.semibold))
                                        .foregroundStyle(PhasorPorcelain.inkMuted)
                                }
                                .padding(.horizontal, 12)
                                .padding(.vertical, 9)
                                .background(PhasorPorcelain.surfaceMuted.opacity(0.65))
                            }
                            .buttonStyle(.plain)

                            if !isCollapsed && !file.rows.isEmpty {
                                ScrollView(.horizontal, showsIndicators: true) {
                                    VStack(alignment: .leading, spacing: 0) {
                                        ForEach(file.rows) { row in
                                            let spec = rowColors(row.kind)
                                            let gutter = formatGutter(row)
                                            HStack(spacing: 6) {
                                                Text(gutter)
                                                    .font(.system(size: 10.5, design: .monospaced))
                                                    .foregroundStyle(PhasorPorcelain.inkMuted)
                                                Text(row.text.isEmpty ? " " : row.text)
                                                    .font(.system(size: 11.5, design: .monospaced))
                                                    .foregroundStyle(spec.fg)
                                            }
                                            .padding(.horizontal, 8)
                                            .padding(.vertical, 1.5)
                                            .frame(maxWidth: .infinity, alignment: .leading)
                                            .background(spec.bg)
                                        }
                                    }
                                    .padding(.vertical, 4)
                                }
                            }
                        }
                        .background(PhasorPorcelain.card, in: RoundedRectangle(cornerRadius: 14, style: .continuous))
                        .overlay(RoundedRectangle(cornerRadius: 14, style: .continuous).stroke(PhasorPorcelain.hairline, lineWidth: 0.8))
                        .clipShape(RoundedRectangle(cornerRadius: 14, style: .continuous))
                    }
                }
                .padding(12)
            }
            .background(PhasorPorcelain.canvas)
        } else {
            VStack {
                Spacer()
                Text("当前工作区暂无代码变更")
                    .font(.footnote)
                    .foregroundStyle(PhasorPorcelain.inkMuted)
                Spacer()
            }
            .frame(maxWidth: .infinity, maxHeight: .infinity)
            .background(PhasorPorcelain.canvas)
        }
    }

    private func formatGutter(_ row: SwiftDiffRow) -> String {
        switch row.kind {
        case "@": return "  @@ "
        case "+": return String(format: "+%3d ", row.newLine ?? 0)
        case "-": return String(format: "-%3d ", row.oldLine ?? 0)
        default: return String(format: " %3d ", row.newLine ?? row.oldLine ?? 0)
        }
    }

    private func rowColors(_ kind: Character) -> (bg: Color, fg: Color) {
        switch kind {
        case "@": return (PhasorPorcelain.appleBlueSoft, PhasorPorcelain.appleBlue)
        case "+": return (PhasorPorcelain.emeraldSoft, PhasorPorcelain.emerald)
        case "-": return (PhasorPorcelain.roseSoft, PhasorPorcelain.rose)
        default: return (.clear, PhasorPorcelain.inkSecondary)
        }
    }
}
