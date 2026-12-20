package dev.phasor.mobile.data

import dev.phasor.mobile.model.ConnectionState
import dev.phasor.mobile.model.DesktopHostProfile
import dev.phasor.mobile.model.WsEnvelope
import kotlinx.coroutines.*
import kotlinx.coroutines.flow.MutableSharedFlow
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.SharedFlow
import kotlinx.coroutines.flow.StateFlow
import okhttp3.Request
import okhttp3.Response
import okhttp3.WebSocket
import okhttp3.WebSocketListener
import java.net.URLEncoder
import kotlin.math.min
import kotlin.math.pow

class PhasorWebSocketManager(
    private val api: PhasorApiClient,
    private val scope: CoroutineScope
) {
    private val _connectionState = MutableStateFlow(ConnectionState.DISCONNECTED)
    val connectionState: StateFlow<ConnectionState> = _connectionState

    private val _events = MutableSharedFlow<WsEnvelope>(extraBufferCapacity = 256)
    val events: SharedFlow<WsEnvelope> = _events

    private val _authExpired = MutableSharedFlow<Unit>(extraBufferCapacity = 4)
    val authExpired: SharedFlow<Unit> = _authExpired

    private val lock = Any()
    private var activeHost: DesktopHostProfile? = null
    private var socket: WebSocket? = null
    private var reconnectJob: Job? = null
    private var attempt = 0
    private var generation = 0

    fun connect(host: DesktopHostProfile) {
        val gen: Int
        val oldSocket: WebSocket?
        synchronized(lock) {
            activeHost = host
            attempt = 0
            generation += 1
            gen = generation
            reconnectJob?.cancel()
            reconnectJob = null
            oldSocket = socket
            socket = null
        }
        oldSocket?.close(1000, "Switching host")
        openSocket(host, gen)
    }

    fun reconnectNow() {
        val host: DesktopHostProfile
        val gen: Int
        val oldSocket: WebSocket?
        synchronized(lock) {
            val cur = activeHost ?: return
            if (_connectionState.value == ConnectionState.CONNECTED) return
            host = cur
            attempt = 0
            generation += 1
            gen = generation
            reconnectJob?.cancel()
            reconnectJob = null
            oldSocket = socket
            socket = null
        }
        oldSocket?.close(1000, "Manual reconnect")
        openSocket(host, gen)
    }

    fun disconnect() {
        val oldSocket: WebSocket?
        synchronized(lock) {
            activeHost = null
            generation += 1
            reconnectJob?.cancel()
            reconnectJob = null
            oldSocket = socket
            socket = null
        }
        oldSocket?.close(1000, "Client disconnect")
        _connectionState.value = ConnectionState.DISCONNECTED
    }

    private fun isCurrentGeneration(gen: Int, hostId: String? = null): Boolean = synchronized(lock) {
        gen == generation && (hostId == null || activeHost?.id == hostId)
    }

    private fun openSocket(host: DesktopHostProfile, gen: Int) {
        val currentAttempt = synchronized(lock) { attempt }
        _connectionState.value =
            if (currentAttempt == 0) ConnectionState.CONNECTING else ConnectionState.RECONNECTING

        scope.launch {
            val wsUrl = resolveWsUrl(host, gen) ?: return@launch
            if (!isCurrentGeneration(gen, host.id)) return@launch

            val requestBuilder = Request.Builder().url(wsUrl)
            if (host.accessToken.isNotBlank() && !wsUrl.contains("ticket=")) {
                requestBuilder.header("Authorization", "Bearer ${host.accessToken}")
            }

            val ws = api.httpClient().newWebSocket(
                requestBuilder.build(),
                object : WebSocketListener() {
                    override fun onOpen(webSocket: WebSocket, response: Response) {
                        if (!isCurrentGeneration(gen, host.id)) {
                            webSocket.close(1000, "Stale generation")
                            return
                        }
                        synchronized(lock) { attempt = 0 }
                        _connectionState.value = ConnectionState.CONNECTED
                    }

                    override fun onMessage(webSocket: WebSocket, text: String) {
                        if (!isCurrentGeneration(gen)) return
                        runCatching { api.json.decodeFromString<WsEnvelope>(text) }
                            .onSuccess { envelope -> _events.tryEmit(envelope) }
                    }

                    override fun onClosing(webSocket: WebSocket, code: Int, reason: String) {
                        webSocket.close(code, reason)
                    }

                    override fun onClosed(webSocket: WebSocket, code: Int, reason: String) {
                        if (!isCurrentGeneration(gen, host.id)) return
                        if (code == 4401 || code == 1008) {
                            _connectionState.value = ConnectionState.DISCONNECTED
                            _authExpired.tryEmit(Unit)
                            return
                        }
                        scheduleReconnect(host, gen)
                    }

                    override fun onFailure(
                        webSocket: WebSocket,
                        t: Throwable,
                        response: Response?
                    ) {
                        if (!isCurrentGeneration(gen, host.id)) return
                        if (response?.code == 401 || response?.code == 403) {
                            _connectionState.value = ConnectionState.DISCONNECTED
                            _authExpired.tryEmit(Unit)
                            return
                        }
                        scheduleReconnect(host, gen)
                    }
                }
            )
            synchronized(lock) {
                if (gen == generation) {
                    socket = ws
                } else {
                    ws.close(1000, "Stale generation")
                }
            }
        }
    }

    private suspend fun resolveWsUrl(host: DesktopHostProfile, gen: Int): String? {
        val wsBase = host.baseUrl
            .trimEnd('/')
            .replaceFirst(Regex("^https://", RegexOption.IGNORE_CASE), "wss://")
            .replaceFirst(Regex("^http://", RegexOption.IGNORE_CASE), "ws://")

        if (host.accessToken.isNotBlank()) {
            try {
                val ticket = api.createWsTicket(host.baseUrl, host.accessToken).ticket
                if (ticket.isNotBlank()) {
                    return "$wsBase/ws?ticket=${URLEncoder.encode(ticket, "UTF-8")}"
                }
            } catch (err: PhasorApiException) {
                if (err.statusCode == 401) {
                    if (isCurrentGeneration(gen, host.id)) {
                        _connectionState.value = ConnectionState.DISCONNECTED
                        _authExpired.tryEmit(Unit)
                    }
                    return null
                }
            } catch (_: Exception) {
                // Fall back to Authorization header over /ws without exposing bearer token in URL query
            }
        }
        return "$wsBase/ws"
    }

    private fun scheduleReconnect(host: DesktopHostProfile, gen: Int) {
        val delayMs: Long
        synchronized(lock) {
            if (gen != generation || activeHost?.id != host.id) return
            _connectionState.value = ConnectionState.RECONNECTING
            attempt += 1
            delayMs = min(15_000L, (1_000L * 2.0.pow((attempt - 1).coerceAtMost(4))).toLong())
            reconnectJob?.cancel()
            reconnectJob = scope.launch {
                delay(delayMs)
                if (isCurrentGeneration(gen, host.id)) {
                    openSocket(host, gen)
                }
            }
        }
    }
}
