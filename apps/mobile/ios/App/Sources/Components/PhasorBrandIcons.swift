import SwiftUI
import UIKit

enum PhasorBrandResolver {
    static func normalizeKey(_ raw: String?) -> String {
        let value = (raw ?? "").trimmingCharacters(in: .whitespacesAndNewlines).lowercased()
        if value.contains("antigravity") || value == "agy" { return "antigravity" }
        if value.contains("claude") || value.contains("opus") || value.contains("sonnet") || value.contains("haiku") || value.contains("anthropic") { return "claude" }
        if value.contains("codex") || value.contains("openai") || value.contains("gpt") || value.hasPrefix("o1") || value.hasPrefix("o3") || value.hasPrefix("o4") { return "codex" }
        if value.contains("gemini") || value.contains("google") { return "gemini" }
        if value.contains("deepseek") || value == "dsh" { return "deepseek" }
        if value.contains("kimi") || value.contains("moonshot") { return "kimi" }
        if value.contains("qwen") { return "qwen" }
        if value.contains("glm") || value.contains("zhipu") || value.contains("chatglm") { return "glm" }
        if value.contains("codebuddy") || value.contains("workbuddy") { return "codebuddy" }
        if value == "pi" || value.contains("pi-cli") { return "pi" }
        if value.contains("opencode") { return "opencode" }
        if value == "omp" || value.contains("oh-my-pi") { return "omp" }
        return value
    }

    static let knownAssetKeys: Set<String> = [
        "antigravity", "claude", "codex", "gemini", "deepseek",
        "kimi", "qwen", "glm", "codebuddy", "pi"
    ]

    static func assetName(for raw: String?) -> String? {
        let key = normalizeKey(raw)
        return knownAssetKeys.contains(key) ? "brand_\(key)" : nil
    }

    static func displayName(for agentId: String) -> String {
        switch normalizeKey(agentId) {
        case "antigravity": return "Antigravity"
        case "claude": return "Claude Code"
        case "codex": return "Codex"
        case "gemini": return "Gemini"
        case "deepseek": return "DeepSeek"
        case "kimi": return "Kimi"
        case "qwen": return "Qwen"
        case "glm": return "GLM"
        case "codebuddy": return "CodeBuddy"
        case "pi": return "Pi"
        case "opencode": return "OpenCode"
        case "omp": return "OMP"
        case "simulator": return "Simulator"
        default:
            return agentId.prefix(1).uppercased() + agentId.dropFirst()
        }
    }

    static func shortModelLabel(_ model: String?) -> String {
        let clean = (model ?? "").trimmingCharacters(in: .whitespacesAndNewlines)
        guard !clean.isEmpty else { return "" }
        let stripped = clean
            .replacingOccurrences(of: "models/", with: "")
            .replacingOccurrences(of: "anthropic/", with: "")
            .replacingOccurrences(of: "openai/", with: "")
            .replacingOccurrences(of: "google/", with: "")
            .replacingOccurrences(of: "claude-", with: "Claude ")
            .replacingOccurrences(of: "gemini-", with: "Gemini ")
            .replacingOccurrences(of: "gpt-", with: "GPT-")
            .replacingOccurrences(of: "deepseek-", with: "DeepSeek ")
            .replacingOccurrences(of: "kimi-", with: "Kimi ")
            .replacingOccurrences(of: "-preview", with: "")
            .replacingOccurrences(of: "-latest", with: "")
        return String(stripped.prefix(26))
    }
}

struct PhasorLogoView: View {
    var size: CGFloat = 28

    var body: some View {
        Group {
            if UIImage(named: "phasor_logo") != nil {
                Image("phasor_logo")
                    .resizable()
                    .scaledToFill()
            } else {
                LinearGradient(
                    colors: [PhasorPorcelain.appleBlue, PhasorPorcelain.applePurple],
                    startPoint: .topLeading,
                    endPoint: .bottomTrailing
                )
                .overlay(
                    Image(systemName: "sparkles")
                        .font(.system(size: size * 0.48, weight: .semibold))
                        .foregroundStyle(.white)
                )
            }
        }
        .frame(width: size, height: size)
        .clipShape(RoundedRectangle(cornerRadius: size * 0.28, style: .continuous))
    }
}

struct AgentBrandIconView: View {
    let agentId: String
    var size: CGFloat = 20

    var body: some View {
        let key = PhasorBrandResolver.normalizeKey(agentId)
        if let name = PhasorBrandResolver.assetName(for: agentId), UIImage(named: name) != nil {
            if key == "codex" || key == "pi" {
                Image(name)
                    .renderingMode(.template)
                    .resizable()
                    .scaledToFit()
                    .foregroundStyle(PhasorPorcelain.inkPrimary)
                    .frame(width: size, height: size)
            } else {
                Image(name)
                    .resizable()
                    .scaledToFit()
                    .frame(width: size, height: size)
            }
        } else if key == "opencode" {
            ZStack {
                RoundedRectangle(cornerRadius: size * 0.24, style: .continuous)
                    .stroke(PhasorPorcelain.inkPrimary, lineWidth: max(1.4, size * 0.1))
                Image(systemName: "chevron.right")
                    .font(.system(size: size * 0.44, weight: .bold))
                    .foregroundStyle(PhasorPorcelain.emerald)
            }
            .frame(width: size, height: size)
        } else if key == "omp" {
            Image(systemName: "cube.fill")
                .font(.system(size: size * 0.72, weight: .semibold))
                .symbolRenderingMode(.hierarchical)
                .foregroundStyle(PhasorPorcelain.applePurple)
                .frame(width: size, height: size)
        } else {
            let monogram = String(agentId.trimmingCharacters(in: .whitespaces).prefix(2)).uppercased()
            Text(monogram.isEmpty ? "AI" : monogram)
                .font(.system(size: max(9, size * 0.44), weight: .bold, design: .rounded))
                .foregroundStyle(PhasorPorcelain.appleBlue)
                .frame(width: size, height: size)
                .background(PhasorPorcelain.appleBlueSoft)
                .clipShape(Circle())
        }
    }
}

struct ModelBrandIconView: View {
    let modelName: String?
    let fallbackAgentId: String
    var size: CGFloat = 14

    var body: some View {
        let resolvedAsset = PhasorBrandResolver.assetName(for: modelName)
            ?? PhasorBrandResolver.assetName(for: fallbackAgentId)
        if let name = resolvedAsset, UIImage(named: name) != nil {
            Image(name)
                .resizable()
                .scaledToFit()
                .frame(width: size, height: size)
        } else {
            AgentBrandIconView(agentId: fallbackAgentId, size: size)
        }
    }
}

enum ProcessTraceKind {
    case thought
    case read
    case edit
    case command
    case subagent
    case delegation
    case approval
    case compact
    case error

    static func classify(_ node: EventNode) -> ProcessTraceKind {
        let stepType = (node.metaStrings["stepType"] ?? "").lowercased()
        let acpKind = (node.metaStrings["acpKind"] ?? "").lowercased()
        let title = (node.title ?? "").lowercased()

        if node.type == "error" { return .error }
        if node.type == "thought" { return .thought }
        if node.type == "delegation" || stepType == "delegation" { return .delegation }
        if node.type == "approval" { return .approval }
        if stepType == "subagent" || title.contains("subagent") || title.contains("worker") { return .subagent }
        if acpKind == "edit" || acpKind == "write" || title.contains("edit") || title.contains("write") || title.contains("patch") { return .edit }
        if acpKind == "execute" || title.contains("command") || title.contains("bash") || title.contains("shell") || title.contains("run") { return .command }
        if title.contains("compact") || title.contains("压缩") { return .compact }
        return .read
    }
}

/// Apple HIG SF Symbols hierarchical dual-tone badge inside a rounded 7pt squircle.
struct ProcessTraceBadge: View {
    let kind: ProcessTraceKind
    var boxSize: CGFloat = 26

    private var spec: (symbol: String, tint: Color, bg: Color) {
        switch kind {
        case .thought:
            return ("sparkles", PhasorPorcelain.applePurple, PhasorPorcelain.applePurpleSoft)
        case .read:
            return ("doc.text", PhasorPorcelain.appleBlue, PhasorPorcelain.appleBlueSoft)
        case .edit:
            return ("pencil.line", PhasorPorcelain.emerald, PhasorPorcelain.emeraldSoft)
        case .command:
            return ("terminal", PhasorPorcelain.inkSecondary, PhasorPorcelain.surfaceMuted)
        case .subagent:
            return ("point.3.connected.trianglepath.dotted", PhasorPorcelain.appleBlue, PhasorPorcelain.appleBlueSoft)
        case .delegation:
            return ("arrow.triangle.branch", PhasorPorcelain.appleBlue, PhasorPorcelain.appleBlueSoft)
        case .approval:
            return ("checkmark.shield", PhasorPorcelain.amber, PhasorPorcelain.amberSoft)
        case .compact:
            return ("rectangle.compress.vertical", PhasorPorcelain.emerald, PhasorPorcelain.emeraldSoft)
        case .error:
            return ("exclamationmark.triangle", PhasorPorcelain.rose, PhasorPorcelain.roseSoft)
        }
    }

    var body: some View {
        let s = spec
        Image(systemName: s.symbol)
            .font(.system(size: boxSize * 0.50, weight: .semibold))
            .symbolRenderingMode(.hierarchical)
            .foregroundStyle(s.tint)
            .frame(width: boxSize, height: boxSize)
            .background(s.bg)
            .clipShape(RoundedRectangle(cornerRadius: 7, style: .continuous))
    }
}
