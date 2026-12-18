import Foundation

public struct ParsedPairingTarget: Equatable {
    public let baseUrl: String
    public let pairingCode: String?
    public let accessToken: String?
}

public enum PairingURIParser {
    public static func normalizeCode(_ raw: String) -> String {
        raw.replacingOccurrences(of: "[\\s-]+", with: "", options: .regularExpression)
            .trimmingCharacters(in: .whitespacesAndNewlines)
    }

    public static func isValidPairingCode(_ raw: String) -> Bool {
        let code = normalizeCode(raw)
        return code.count == 6 && code.allSatisfy(\.isNumber)
    }

    public static func normalizeBaseUrl(_ raw: String) -> String {
        var trimmed = raw.trimmingCharacters(in: .whitespacesAndNewlines)
        while trimmed.hasSuffix("/") {
            trimmed.removeLast()
        }
        guard !trimmed.isEmpty else { return "" }
        if trimmed.lowercased().hasPrefix("http://") || trimmed.lowercased().hasPrefix("https://") {
            return trimmed
        }
        return "https://\(trimmed)"
    }

    public static func parse(_ rawInput: String) -> ParsedPairingTarget? {
        let trimmed = rawInput.trimmingCharacters(in: .whitespacesAndNewlines)
        guard !trimmed.isEmpty, let components = URLComponents(string: trimmed) else {
            return nil
        }
        let scheme = (components.scheme ?? "").lowercased()
        let queryItems = components.queryItems ?? []
        func query(_ name: String) -> String? {
            queryItems.first(where: { $0.name == name })?.value
        }

        if scheme == "phasor" {
            guard let rawHost = query("url") else { return nil }
            let baseUrl = normalizeBaseUrl(rawHost)
            guard !baseUrl.isEmpty else { return nil }
            let rawCode = query("code") ?? query("pair")
            let normalizedCode = rawCode.map(normalizeCode)
            let token = query("token")?.trimmingCharacters(in: .whitespacesAndNewlines)
            return ParsedPairingTarget(
                baseUrl: baseUrl,
                pairingCode: normalizedCode?.isEmpty == false ? normalizedCode : nil,
                accessToken: token?.isEmpty == false ? token : nil
            )
        }

        if scheme == "http" || scheme == "https" {
            guard let host = components.host, !host.isEmpty else { return nil }
            let portPart = components.port.map { ":\($0)" } ?? ""
            let baseUrl = "\(scheme)://\(host)\(portPart)"
            let rawCode = query("pair") ?? query("code")
            let normalizedCode = rawCode.map(normalizeCode)
            let token = query("token")?.trimmingCharacters(in: .whitespacesAndNewlines)
            return ParsedPairingTarget(
                baseUrl: baseUrl,
                pairingCode: normalizedCode?.isEmpty == false ? normalizedCode : nil,
                accessToken: token?.isEmpty == false ? token : nil
            )
        }

        return nil
    }
}
