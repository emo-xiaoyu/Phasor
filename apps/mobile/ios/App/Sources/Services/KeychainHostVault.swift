import Foundation
import LocalAuthentication
import Security

final class KeychainHostVault {
    private let service = "dev.phasor.mobile.hosts"
    private let hostsKey = "phasor_desktop_hosts_v1"
    private let activeHostKey = "phasor_active_host_id"
    private let biometricKey = "phasor_biometric_lock_enabled"
    private let autoSubmitVoiceKey = "phasor_auto_submit_voice_enabled"

    func listHosts() -> [DesktopHostProfile] {
        guard let data = UserDefaults.standard.data(forKey: hostsKey),
              let hosts = try? JSONDecoder().decode([DesktopHostProfile].self, from: data)
        else {
            return []
        }
        return hosts
    }

    func activeHostId() -> String? {
        UserDefaults.standard.string(forKey: activeHostKey)
    }

    func setActiveHostId(_ id: String?) {
        if let id {
            UserDefaults.standard.set(id, forKey: activeHostKey)
        } else {
            UserDefaults.standard.removeObject(forKey: activeHostKey)
        }
    }

    func token(for hostId: String) -> String {
        let query: [String: Any] = [
            kSecClass as String: kSecClassGenericPassword,
            kSecAttrService as String: service,
            kSecAttrAccount as String: hostId,
            kSecReturnData as String: true,
            kSecMatchLimit as String: kSecMatchLimitOne
        ]
        var result: AnyObject?
        let status = SecItemCopyMatching(query as CFDictionary, &result)
        guard status == errSecSuccess,
              let data = result as? Data,
              let token = String(data: data, encoding: .utf8)
        else {
            return ""
        }
        return token
    }

    @discardableResult
    func upsertHost(_ profile: DesktopHostProfile, accessToken: String) -> [DesktopHostProfile] {
        var existing = listHosts()
        let removed = existing.filter {
            $0.id == profile.id || $0.baseUrl.caseInsensitiveCompare(profile.baseUrl) == .orderedSame
        }
        for old in removed {
            deleteToken(for: old.id)
        }
        existing.removeAll {
            $0.id == profile.id || $0.baseUrl.caseInsensitiveCompare(profile.baseUrl) == .orderedSame
        }
        let next = [profile] + existing
        saveHosts(next)
        saveToken(accessToken, for: profile.id)
        setActiveHostId(profile.id)
        return next
    }

    @discardableResult
    func removeHost(id: String) -> [DesktopHostProfile] {
        deleteToken(for: id)
        let next = listHosts().filter { $0.id != id }
        saveHosts(next)
        if activeHostId() == id {
            setActiveHostId(next.first?.id)
        }
        return next
    }

    func isBiometricLockEnabled() -> Bool {
        UserDefaults.standard.bool(forKey: biometricKey)
    }

    func setBiometricLockEnabled(_ enabled: Bool) {
        UserDefaults.standard.set(enabled, forKey: biometricKey)
    }

    func isAutoSubmitVoiceEnabled() -> Bool {
        UserDefaults.standard.bool(forKey: autoSubmitVoiceKey)
    }

    func setAutoSubmitVoiceEnabled(_ enabled: Bool) {
        UserDefaults.standard.set(enabled, forKey: autoSubmitVoiceKey)
    }

    private func saveHosts(_ hosts: [DesktopHostProfile]) {
        if let data = try? JSONEncoder().encode(hosts) {
            UserDefaults.standard.set(data, forKey: hostsKey)
        }
    }

    private func saveToken(_ token: String, for hostId: String) {
        deleteToken(for: hostId)
        guard let data = token.data(using: .utf8) else { return }
        let query: [String: Any] = [
            kSecClass as String: kSecClassGenericPassword,
            kSecAttrService as String: service,
            kSecAttrAccount as String: hostId,
            kSecValueData as String: data,
            kSecAttrAccessible as String: kSecAttrAccessibleAfterFirstUnlockThisDeviceOnly
        ]
        SecItemAdd(query as CFDictionary, nil)
    }

    private func deleteToken(for hostId: String) {
        let query: [String: Any] = [
            kSecClass as String: kSecClassGenericPassword,
            kSecAttrService as String: service,
            kSecAttrAccount as String: hostId
        ]
        SecItemDelete(query as CFDictionary)
    }
}

enum BiometricAuthenticator {
    static func authenticate(reason: String) async -> Bool {
        let context = LAContext()
        var authError: NSError?
        guard context.canEvaluatePolicy(.deviceOwnerAuthentication, error: &authError) else {
            return true
        }
        return await withCheckedContinuation { continuation in
            context.evaluatePolicy(.deviceOwnerAuthentication, localizedReason: reason) { success, _ in
                continuation.resume(returning: success)
            }
        }
    }
}
