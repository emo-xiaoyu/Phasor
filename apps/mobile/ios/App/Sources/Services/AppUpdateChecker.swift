import Foundation

public struct AppUpdateInfo: Identifiable, Hashable {
    public let id: String
    public let version: String
    public let tagName: String
    public let releaseUrl: String
    public let ipaDownloadUrl: String?
    public let releaseNotes: String

    public init(
        version: String,
        tagName: String,
        releaseUrl: String,
        ipaDownloadUrl: String?,
        releaseNotes: String
    ) {
        self.id = tagName
        self.version = version
        self.tagName = tagName
        self.releaseUrl = releaseUrl
        self.ipaDownloadUrl = ipaDownloadUrl
        self.releaseNotes = releaseNotes
    }
}

private struct GitHubReleaseAssetDTO: Decodable {
    let name: String
    let browserDownloadUrl: String

    enum CodingKeys: String, CodingKey {
        case name
        case browserDownloadUrl = "browser_download_url"
    }
}

private struct GitHubReleaseDTO: Decodable {
    let tagName: String
    let htmlUrl: String
    let body: String?
    let draft: Bool?
    let prerelease: Bool?
    let assets: [GitHubReleaseAssetDTO]?

    enum CodingKeys: String, CodingKey {
        case tagName = "tag_name"
        case htmlUrl = "html_url"
        case body
        case draft
        case prerelease
        case assets
    }
}

public enum AppUpdateChecker {
    public static let latestReleaseAPI = "https://api.github.com/repos/emo-xiaoyu/Phasor/releases/latest"
    public static let releasesPageURL = "https://github.com/emo-xiaoyu/Phasor/releases"
    public static let altStoreSourceURL = "https://raw.githubusercontent.com/emo-xiaoyu/Phasor/main/docs/altstore-source.json"

    public static var currentAppVersion: String {
        (Bundle.main.infoDictionary?["CFBundleShortVersionString"] as? String)?
            .trimmingCharacters(in: .whitespacesAndNewlines)
            .nonEmpty ?? "4.0.0"
    }

    public static func normalizeVersion(_ raw: String) -> String {
        var s = raw.trimmingCharacters(in: .whitespacesAndNewlines)
        if s.hasPrefix("v") || s.hasPrefix("V") {
            s.removeFirst()
        }
        if let dash = s.firstIndex(of: "-") {
            s = String(s[..<dash])
        }
        if let plus = s.firstIndex(of: "+") {
            s = String(s[..<plus])
        }
        return s
    }

    public static func isNewerVersion(_ candidate: String, than current: String) -> Bool {
        let a = normalizeVersion(candidate).split(separator: ".").map { Int($0) ?? 0 }
        let b = normalizeVersion(current).split(separator: ".").map { Int($0) ?? 0 }
        let count = max(a.count, b.count, 3)
        for idx in 0..<count {
            let av = idx < a.count ? a[idx] : 0
            let bv = idx < b.count ? b[idx] : 0
            if av != bv { return av > bv }
        }
        return false
    }

    public static func checkLatestRelease(currentVersion: String = currentAppVersion) async throws -> AppUpdateInfo? {
        guard let url = URL(string: latestReleaseAPI) else { return nil }
        var req = URLRequest(url: url)
        req.timeoutInterval = 15
        req.setValue("application/vnd.github+json", forHTTPHeaderField: "Accept")
        req.setValue("Phasor-iOS/\(currentVersion)", forHTTPHeaderField: "User-Agent")

        let (data, response) = try await URLSession.shared.data(for: req)
        if let http = response as? HTTPURLResponse, !(200...299).contains(http.statusCode) {
            throw PhasorAPIError(statusCode: http.statusCode, message: "检查更新失败 (HTTP \(http.statusCode))")
        }

        let release = try JSONDecoder().decode(GitHubReleaseDTO.self, from: data)
        if release.draft == true || release.prerelease == true || release.tagName.isEmpty {
            return nil
        }

        let normalized = normalizeVersion(release.tagName)
        guard isNewerVersion(normalized, than: currentVersion) else {
            return nil
        }

        let ipaUrl = release.assets?.first(where: { $0.name.lowercased().hasSuffix(".ipa") })?.browserDownloadUrl
        return AppUpdateInfo(
            version: normalized,
            tagName: release.tagName,
            releaseUrl: release.htmlUrl.isEmpty ? releasesPageURL : release.htmlUrl,
            ipaDownloadUrl: ipaUrl,
            releaseNotes: extractBriefNotes(release.body ?? "")
        )
    }

    private static func extractBriefNotes(_ body: String) -> String {
        let trimmed = body.trimmingCharacters(in: .whitespacesAndNewlines)
        guard !trimmed.isEmpty else { return "包含新特性、性能优化与问题修复。" }
        let source: String
        if let range = trimmed.range(of: "## 中文发布说明") {
            source = String(trimmed[range.upperBound...]).trimmingCharacters(in: .whitespacesAndNewlines)
        } else {
            source = trimmed
        }
        let lines = source
            .components(separatedBy: .newlines)
            .map { $0.trimmingCharacters(in: .whitespaces) }
            .filter { !$0.isEmpty && !$0.hasPrefix("|") && !$0.hasPrefix(">") }
            .prefix(8)
        return String(lines.joined(separator: "\n").prefix(420))
    }
}

private extension String {
    var nonEmpty: String? {
        isEmpty ? nil : self
    }
}
