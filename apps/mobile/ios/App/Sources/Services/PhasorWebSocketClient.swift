import Foundation

@MainActor
final class PhasorWebSocketClient {
    private let api: PhasorAPIClient
    private let session = URLSession(configuration: .default)
    private var task: URLSessionWebSocketTask?
    private var receiveTask: Task<Void, Never>?
    private var pingTask: Task<Void, Never>?
    private var reconnectTask: Task<Void, Never>?

    private var baseUrl: String = ""
    private var accessToken: String = ""
    private var attempt = 0
    private var generation = 0

    var onStateChange: ((ConnectionState) -> Void)?
    var onRawEvent: ((Data) -> Void)?

    init(api: PhasorAPIClient) {
        self.api = api
    }

    func connect(baseUrl: String, accessToken: String) {
        self.baseUrl = baseUrl
        self.accessToken = accessToken
        self.attempt = 0
        self.generation += 1
        stopCurrentTasks()
        openSocket(gen: generation)
    }

    func reconnectNow() {
        guard !baseUrl.isEmpty else { return }
        attempt = 0
        generation += 1
        stopCurrentTasks()
        openSocket(gen: generation)
    }

    func disconnect() {
        baseUrl = ""
        accessToken = ""
        generation += 1
        stopCurrentTasks()
        onStateChange?(.disconnected)
    }

    private func stopCurrentTasks() {
        reconnectTask?.cancel()
        pingTask?.cancel()
        receiveTask?.cancel()
        task?.cancel(with: .goingAway, reason: nil)
        task = nil
    }

    private func openSocket(gen: Int) {
        onStateChange?(attempt == 0 ? .connecting : .reconnecting)
        let currentBase = baseUrl
        let currentToken = accessToken

        receiveTask = Task { [weak self] in
            guard let self else { return }
            guard let url = await self.resolveWsURL(baseUrl: currentBase, token: currentToken) else {
                self.scheduleReconnect(gen: gen)
                return
            }
            guard gen == self.generation else { return }

            var req = URLRequest(url: url)
            if !currentToken.isEmpty && !(url.query?.contains("ticket=") ?? false) {
                req.setValue("Bearer \(currentToken)", forHTTPHeaderField: "Authorization")
            }

            let wsTask = self.session.webSocketTask(with: req)
            self.task = wsTask
            wsTask.resume()
            self.attempt = 0
            self.onStateChange?(.connected)
            self.startPingLoop(wsTask: wsTask, gen: gen)

            while !Task.isCancelled && gen == self.generation {
                do {
                    let message = try await wsTask.receive()
                    switch message {
                    case .string(let text):
                        if let data = text.data(using: .utf8) {
                            self.onRawEvent?(data)
                        }
                    case .data(let data):
                        self.onRawEvent?(data)
                    @unknown default:
                        break
                    }
                } catch {
                    if gen == self.generation {
                        self.scheduleReconnect(gen: gen)
                    }
                    break
                }
            }
        }
    }

    private func startPingLoop(wsTask: URLSessionWebSocketTask, gen: Int) {
        pingTask?.cancel()
        pingTask = Task {
            while !Task.isCancelled && gen == self.generation {
                try? await Task.sleep(nanoseconds: 25_000_000_000)
                if Task.isCancelled || gen != self.generation { break }
                wsTask.sendPing { _ in }
            }
        }
    }

    private func resolveWsURL(baseUrl: String, token: String) async -> URL? {
        var wsBase = baseUrl.trimmingCharacters(in: CharacterSet(charactersIn: "/"))
        if wsBase.lowercased().hasPrefix("https://") {
            wsBase = "wss://" + wsBase.dropFirst(8)
        } else if wsBase.lowercased().hasPrefix("http://") {
            wsBase = "ws://" + wsBase.dropFirst(7)
        }

        if !token.isEmpty {
            if let ticketResp = try? await api.createWsTicket(baseUrl: baseUrl, token: token),
               !ticketResp.ticket.isEmpty,
               let encoded = ticketResp.ticket.addingPercentEncoding(withAllowedCharacters: .urlQueryAllowed) {
                return URL(string: "\(wsBase)/ws?ticket=\(encoded)")
            }
            if let encoded = token.addingPercentEncoding(withAllowedCharacters: .urlQueryAllowed) {
                return URL(string: "\(wsBase)/ws?token=\(encoded)")
            }
        }
        return URL(string: "\(wsBase)/ws")
    }

    private func scheduleReconnect(gen: Int) {
        guard gen == generation, !baseUrl.isEmpty else { return }
        onStateChange?(.reconnecting)
        attempt += 1
        let seconds = min(15.0, pow(2.0, Double(min(attempt - 1, 4))))
        reconnectTask?.cancel()
        reconnectTask = Task { [weak self] in
            try? await Task.sleep(nanoseconds: UInt64(seconds * 1_000_000_000))
            guard let self, !Task.isCancelled, gen == self.generation else { return }
            self.openSocket(gen: gen)
        }
    }
}
