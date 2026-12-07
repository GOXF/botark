package com.qybaihe.botark.model

import kotlinx.serialization.Serializable
import java.util.Calendar

/**
 * #96 MCP 控制 (desktop: src/shared/mobileSyncMcp.ts). Every field is optional: an older desktop
 * lacks [CAP_MCP] in snapshot.caps and the phone shows 「电脑端还不支持 MCP 控制」.
 */
const val CAP_MCP = "mcp-control"

@Serializable
data class McpSettings(val enabled: Boolean = false, val access: String = "read", val askEach: Boolean = true) {
    val canSend: Boolean get() = access == "send"
}

/** 「经 Claude（MCP）· 你在手机上允许 · 12:21」 under a message an external AI sent. */
@Serializable
data class McpVia(val client: String, val approvedBy: String = "auto", val at: Double = 0.0) {
    val approvedLabel: String get() = when (approvedBy) {
        "phone" -> "你在手机上允许"
        "desktop" -> "你在电脑上允许"
        else -> "无需确认"
    }
}

@Serializable
data class McpPending(
    val id: String,
    val client: String = "AI",
    val kind: String = "send",
    val botId: String = "",
    val botName: String = "",
    val sessionTitle: String? = null,
    val text: String = "",
    val createdAt: Double = 0.0,
    val expiresAt: Double = 0.0
) {
    val action: String get() = when (kind) {
        "retry" -> "想再发一次"
        "recall" -> "想撤回一条"
        else -> "想替你发一条消息"
    }
}

@Serializable
data class McpLogEntry(val at: Double = 0.0, val client: String = "", val text: String = "", val tag: String? = null, val tone: String? = null)

@Serializable
data class McpClient(val id: String, val name: String = "AI", val lastSeenAt: Double = 0.0)

@Serializable
data class McpAddress(val kind: String = "other", val url: String)

@Serializable
data class McpStale(val count: Int = 0, val lastAt: Double = 0.0)

@Serializable
data class McpFailure(val client: String = "", val botName: String = "", val reason: String = "", val at: Double = 0.0)

@Serializable
data class McpState(
    val settings: McpSettings = McpSettings(),
    val tokenTail: String = "",
    val addresses: List<McpAddress> = emptyList(),
    val relayOk: Boolean = true,
    val clients: List<McpClient> = emptyList(),
    val log: List<McpLogEntry> = emptyList(),
    val pending: List<McpPending> = emptyList(),
    val staleToken: McpStale? = null,
    val lastFailure: McpFailure? = null
) {
    val directAddress: McpAddress? get() = addresses.firstOrNull { it.kind == "wifi" } ?: addresses.firstOrNull { it.kind != "relay" }
    val relayAddress: McpAddress? get() = addresses.firstOrNull { it.kind == "relay" }
}

/** Body of every /api/mobile/v1/mcp* answer. */
@Serializable
data class McpResponse(val ok: Boolean = true, val mcp: McpState? = null, val token: String? = null, val message: String? = null, val already: Boolean = false)

/**
 * Phone rule (用户 2026-12-07, the desktop checks it too): only turn off or lower.
 * Turning on, raising to 可发消息 and switching 每条先问我 off happen on the desktop.
 */
object McpPhoneRules {
    fun canToggleEnabled(s: McpSettings): Boolean = s.enabled
    fun canPickSend(s: McpSettings): Boolean = s.canSend
    fun canToggleAskEach(s: McpSettings): Boolean = !s.askEach
}

/** HH:mm in the phone's zone for a desktop epoch-ms time. */
fun mcpClock(at: Double): String {
    val c = Calendar.getInstance().apply { timeInMillis = at.toLong() }
    return "%02d:%02d".format(c.get(Calendar.HOUR_OF_DAY), c.get(Calendar.MINUTE))
}
