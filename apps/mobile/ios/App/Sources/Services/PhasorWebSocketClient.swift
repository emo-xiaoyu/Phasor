import Foundation

private final class WebSocketDelegateBridge: NSObject, URLSessionWebSocketDelegate, @unchecked Sendable {
    var onOpen: ((URLSessionWebSocketTask) -> Void)?
    var onClose: ((URLSessionWebSocketTask, URLSessionWebSocketTask.CloseCode) -> Void)?

    func urlSession(
        _ session: URLSession,
        webSocketTask: URLSessionWebSocketTask,
        didOpenWithProtocol protocolName: String?
    ) {
        onOpen?(webSocketTask)
    }

    func urlSession(
        _ session: URLSession,
        webSocketTask: URLSessionWebSocketTask,
        didCloseWith closeCode: URLSessionWebSocketTask.CloseCode,
        reason: Data?
    ) {
        onClose?(webSocketTask, closeCode)
    }
}

@MainActor
final class PhasorWebSocketClient {
    private let api: PhasorAPIClient
    private let delegateBridge = WebSocketDelegateBridge()
    private lazy var session: URLSession = {
        let config = URLSessionConfiguration.default
        config.waitsForConnectivity = false
        return URLSession(configuration: config, delegate: delegateBridge, delegateQueue: nil)
    }()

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
    var onAuthExpired: (() -> Void)?

    init(api: PhasorAPIClient) {
        self.api = api
        delegateBridge.onOpen = { [weak self] openedTask in
            Task { @MainActor [weak self] in
                guard let self, self.task === openedTask else { return }
                self.attempt = 0
                self.onStateChange?(.connected)
            }
        }
        delegateBridge.onClose = { [weak self] closedTask, closeCode in
            Task { @MainActor [weak self] in
                guard let self, self.task === closedTask else { return }
                if closeCode.rawValue == 4401 || closeCode == .policyViolation {
                    self.stopCurrentTasks()
                    self.onStateChange?(.disconnected)
                    self.onAuthExpired?()
                }
            }
        }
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

    func invalidate() {
        disconnect()
        session.invalidateAndCancel()
    }

    private func stopCurrentTasks() {
        reconnectTask?.cancel()
        reconnectTask = nil
        pingTask?.cancel()
        pingTask = nil
        receiveTask?.cancel()
        receiveTask = nil
        task?.cancel(with: .goingAway, reason: nil)
        task = nil
    }

    private enum WsResolveOutcome {
        case url(URL)
        case authExpired
        case invalid
    }

    private func openSocket(gen: Int) {
        onStateChange?(attempt == 0 ? .connecting : .reconnecting)
        let currentBase = baseUrl
        let currentToken = accessToken

        receiveTask = Task { [weak self] in
            guard let self else { return }
            let outcome = await self.resolveWsURL(baseUrl: currentBase, token: currentToken)
            guard gen == self.generation else { return }

            let url: URL
            switch outcome {
            case .url(let resolved):
                url = resolved
            case .authExpired:
                self.stopCurrentTasks()
                self.onStateChange?(.disconnected)
                self.onAuthExpired?()
                return
            case .invalid:
                self.scheduleReconnect(gen: gen)
                return
            }

            var req = URLRequest(url: url)
            if !currentToken.isEmpty && !(url.query?.contains("ticket=") ?? false) {
                req.setValue("Bearer \(currentToken)", forHTTPHeaderField: "Authorization")
            }

            let wsTask = self.session.webSocketTask(with: req)
            self.task = wsTask
            wsTask.resume()
            // NOTE: `attempt = 0` and `.connected` are emitted ONLY inside `didOpenWithProtocol`
            // after the server actually accepts the WebSocket upgrade handshake!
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
        pingTask = Task { [weak self] in
            while !Task.isCancelled {
                try? await Task.sleep(nanoseconds: 25_000_000_000)
                guard let self, !Task.isCancelled, gen == self.generation else { break }
                wsTask.sendPing { _ in }
            }
        }
    }

    private func resolveWsURL(baseUrl: String, token: String) async -> WsResolveOutcome {
        var wsBase = baseUrl.trimmingCharacters(in: CharacterSet(charactersIn: "/"))
        if wsBase.lowercased().hasPrefix("https://") {
            wsBase = "wss://" + wsBase.dropFirst(8)
        } else if wsBase.lowercased().hasPrefix("http://") {
            wsBase = "ws://" + wsBase.dropFirst(7)
        }

        if !token.isEmpty {
            do {
                let ticketResp = try await api.createWsTicket(baseUrl: baseUrl, token: token)
                if !ticketResp.ticket.isEmpty,
                   let encoded = ticketResp.ticket.addingPercentEncoding(withAllowedCharacters: .urlQueryAllowed),
                   let url = URL(string: "\(wsBase)/ws?ticket=\(encoded)") {
                    return .url(url)
                }
            } catch let apiErr as PhasorAPIError {
                if apiErr.statusCode == 401 {
                    return .authExpired
                }
            } catch {
                // Fall back to Authorization header over /ws without exposing bearer token in URL query
            }
        }

        if let url = URL(string: "\(wsBase)/ws") {
            return .url(url)
        }
        return .invalid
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
