package com.qybaihe.botark.viewmodel

import com.qybaihe.botark.model.McpPending
import com.qybaihe.botark.model.McpResponse
import com.qybaihe.botark.model.McpState
import com.qybaihe.botark.model.PairedDesktopInfo
import com.qybaihe.botark.service.DesktopBridgeClient
import com.qybaihe.botark.service.DesktopBridgeException
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.flow.update
import kotlinx.coroutines.launch
import kotlinx.serialization.json.JsonPrimitive

data class McpUi(
    val state: McpState? = null,
    val loading: Boolean = false,
    /** The desktop answered 404 / lacks the cap: 「电脑端还不支持 MCP 控制」. */
    val unsupported: Boolean = false,
    /** Confirmations this phone already answered (hidden until the desktop's next state). */
    val answered: Set<String> = emptySet(),
    val error: String? = null
) {
    val pending: McpPending? get() = state?.pending?.firstOrNull { it.id !in answered }
}

/** #96 phone side of MCP 控制. Kept out of BotArkViewModel (already over 400 lines). */
class McpController(
    private val scope: CoroutineScope,
    private val bridge: DesktopBridgeClient,
    private val desktop: () -> PairedDesktopInfo?
) {
    private val _state = MutableStateFlow(McpUi())
    val state: StateFlow<McpUi> = _state.asStateFlow()

    fun clearError() = _state.update { it.copy(error = null) }

    /** `mcp` frame from the desktop. */
    fun note(mcp: McpState) = _state.update { it.copy(state = mcp, unsupported = false, answered = it.answered intersect mcp.pending.map { p -> p.id }.toSet()) }

    fun markUnsupported(unsupported: Boolean) = _state.update { it.copy(unsupported = unsupported) }

    fun refresh() = launchCall(loading = true) { bridge.mcpState(it) }

    /** Phone may only lower: the UI disables the rest, and the desktop refuses it anyway. */
    fun turnOff() = settings("enabled" to JsonPrimitive(false))
    fun setReadOnly() = settings("access" to JsonPrimitive("read"))
    fun askEachOn() = settings("askEach" to JsonPrimitive(true))

    fun rotate() = launchCall { bridge.mcpRotate(it) }
    fun disconnect(clientId: String) = launchCall { bridge.mcpDisconnect(it, clientId) }

    fun copyToken(onToken: (String) -> Unit) {
        val d = desktop() ?: return _state.update { it.copy(error = "要连上电脑才能复制口令") }
        scope.launch { guard { onToken(bridge.mcpToken(d)) } }
    }

    fun decide(id: String, allow: Boolean, quiet: Boolean) {
        val d = desktop() ?: return _state.update { it.copy(error = "要连上电脑才能确认") }
        _state.update { it.copy(answered = it.answered + id) }
        scope.launch { guard { apply(bridge.mcpConfirm(d, id, allow, quiet)) } }
    }

    private fun settings(vararg patch: Pair<String, JsonPrimitive>) = launchCall { bridge.mcpSettings(it, mapOf(*patch)) }

    private fun launchCall(loading: Boolean = false, call: suspend (PairedDesktopInfo) -> McpResponse) {
        val d = desktop() ?: return
        if (loading) _state.update { it.copy(loading = true) }
        scope.launch {
            guard { apply(call(d)) }
            _state.update { it.copy(loading = false) }
        }
    }

    private fun apply(res: McpResponse) {
        res.mcp?.let { note(it) }
    }

    private suspend fun guard(block: suspend () -> Unit) {
        try {
            block()
        } catch (e: CancellationException) {
            throw e
        } catch (e: DesktopBridgeException) {
            val old = e.message?.contains("版本较旧") == true
            _state.update { it.copy(error = if (old) null else e.message ?: "电脑端没有响应", unsupported = it.unsupported || old) }
        } catch (_: Exception) {
            _state.update { it.copy(error = "电脑端没有响应") }
        }
    }
}
