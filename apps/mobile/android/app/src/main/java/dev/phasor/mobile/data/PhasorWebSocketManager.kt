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

    private var activeHost: DesktopHostProfile? = null
    private var socket: WebSocket? = null
    private var reconnectJob: Job? = null
    private var attempt = 0
    private var generation = 0

    fun connect(host: DesktopHostProfile) {
        activeHost = host
        attempt = 0
        generation += 1
        reconnectJob?.cancel()
        socket?.close(1000, "Switching host")
        socket = null
        openSocket(host, generation)
    }

    fun reconnectNow() {
        val host = activeHost ?: return
        if (_connectionState.value == ConnectionState.CONNECTED) return
        attempt = 0
        generation += 1
        reconnectJob?.cancel()
        openSocket(host, generation)
    }

    fun disconnect() {
        activeHost = null
        generation += 1
        reconnectJob?.cancel()
        socket?.close(1000, "Client disconnect")
        socket = null
        _connectionState.value = ConnectionState.DISCONNECTED
    }

    private fun openSocket(host: DesktopHostProfile, gen: Int) {
        _connectionState.value =
            if (attempt == 0) ConnectionState.CONNECTING else ConnectionState.RECONNECTING

        scope.launch {
            val wsUrl = resolveWsUrl(host)
            if (gen != generation) return@launch

            val requestBuilder = Request.Builder().url(wsUrl)
            if (host.accessToken.isNotBlank() && !wsUrl.contains("ticket=")) {
                requestBuilder.header("Authorization", "Bearer ${host.accessToken}")
            }

            val ws = api.httpClient().newWebSocket(
                requestBuilder.build(),
                object : WebSocketListener() {
                    override fun onOpen(webSocket: WebSocket, response: Response) {
                        if (gen != generation) {
                            webSocket.close(1000, "Stale generation")
                            return
                        }
                        attempt = 0
                        _connectionState.value = ConnectionState.CONNECTED
                    }

                    override fun onMessage(webSocket: WebSocket, text: String) {
                        if (gen != generation) return
                        runCatching { api.json.decodeFromString<WsEnvelope>(text) }
                            .onSuccess { envelope -> _events.tryEmit(envelope) }
                    }

                    override fun onClosing(webSocket: WebSocket, code: Int, reason: String) {
                        webSocket.close(code, reason)
                    }

                    override fun onClosed(webSocket: WebSocket, code: Int, reason: String) {
                        if (gen != generation) return
                        scheduleReconnect(host, gen)
                    }

                    override fun onFailure(
                        webSocket: WebSocket,
                        t: Throwable,
                        response: Response?
                    ) {
                        if (gen != generation) return
                        scheduleReconnect(host, gen)
                    }
                }
            )
            socket = ws
        }
    }

    private suspend fun resolveWsUrl(host: DesktopHostProfile): String {
        val wsBase = host.baseUrl
            .trimEnd('/')
            .replaceFirst(Regex("^https://", RegexOption.IGNORE_CASE), "wss://")
            .replaceFirst(Regex("^http://", RegexOption.IGNORE_CASE), "ws://")

        if (host.accessToken.isNotBlank()) {
            val ticket = runCatching {
                api.createWsTicket(host.baseUrl, host.accessToken).ticket
            }.getOrNull()
            if (!ticket.isNullOrBlank()) {
                return "$wsBase/ws?ticket=${URLEncoder.encode(ticket, "UTF-8")}"
            }
            return "$wsBase/ws?token=${URLEncoder.encode(host.accessToken, "UTF-8")}"
        }
        return "$wsBase/ws"
    }

    private fun scheduleReconnect(host: DesktopHostProfile, gen: Int) {
        if (gen != generation || activeHost?.id != host.id) return
        _connectionState.value = ConnectionState.RECONNECTING
        attempt += 1
        val delayMs = min(15_000L, (1_000L * 2.0.pow((attempt - 1).coerceAtMost(4))).toLong())
        reconnectJob?.cancel()
        reconnectJob = scope.launch {
            delay(delayMs)
            if (gen == generation && activeHost?.id == host.id) {
                openSocket(host, gen)
            }
        }
    }
}
