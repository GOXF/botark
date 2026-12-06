package com.qybaihe.botark.model

import kotlinx.serialization.Serializable
import java.util.Calendar

/**
 * #94 past sessions, option buttons and interactive cards (desktop: src/shared/mobileSyncSessions.ts).
 * Every field is optional: an older desktop sends none of them and the phone hides the entry points.
 */
const val CAP_SESSIONS = "sessions-widgets"

@Serializable
data class SyncedOption(
    val widgetId: String,
    val options: List<String> = emptyList(),
    val selectedText: String? = null,
    val customInputPlaceholder: String? = null
)

/** Read-only progress card; the live view stays on the computer. */
@Serializable
data class SyncedCard(
    val widgetId: String,
    val kind: String = "progress",
    val title: String = "",
    val subtitle: String? = null,
    val status: String? = null
)

/** First answer to an option / approval: `by` is "phone" or "desktop". */
@Serializable
data class InteractionRecord(
    val answer: String,
    val by: String = "desktop",
    val at: Double = 0.0,
    val label: String? = null
)

@Serializable
data class SessionSummary(
    val id: String,
    val title: String = "",
    val updatedAt: Double = 0.0,
    val preview: String? = null,
    val messageCount: Int? = null
)

@Serializable
data class SessionsPage(
    val ok: Boolean = false,
    val message: String? = null,
    val sessions: List<SessionSummary> = emptyList(),
    val total: Int = 0,
    val nextOffset: Int? = null,
    val activeSessionId: String? = null
)

@Serializable
data class HistoryPage(
    val ok: Boolean = false,
    val message: String? = null,
    val messages: List<SyncedMessage> = emptyList(),
    val start: Int = 0,
    val total: Int = 0
)

@Serializable
data class InteractionResponse(
    val ok: Boolean = false,
    val message: String? = null,
    val already: Boolean = false,
    val record: InteractionRecord? = null
)

fun optionKey(botId: String, messageId: String, widgetId: String) = "opt:$botId:$messageId:$widgetId"
fun approvalKey(accountId: String, approvalId: String) = "apv:$accountId:$approvalId"

enum class SessionGroup(val label: String) { TODAY("今天"), YESTERDAY("昨天"), EARLIER("更早") }

/** Groups (already newest-first) sessions into 今天 / 昨天 / 更早 by the phone's local day. */
fun groupSessions(list: List<SessionSummary>, nowMs: Long = System.currentTimeMillis()): List<Pair<SessionGroup, List<SessionSummary>>> {
    val cal = Calendar.getInstance().apply {
        timeInMillis = nowMs
        set(Calendar.HOUR_OF_DAY, 0); set(Calendar.MINUTE, 0); set(Calendar.SECOND, 0); set(Calendar.MILLISECOND, 0)
    }
    val today = cal.timeInMillis
    val yesterday = today - 24L * 3600 * 1000
    return list.groupBy {
        when {
            it.updatedAt >= today -> SessionGroup.TODAY
            it.updatedAt >= yesterday -> SessionGroup.YESTERDAY
            else -> SessionGroup.EARLIER
        }
    }.toList().sortedBy { it.first.ordinal }
}

/** How one option button looks: idle (tappable), chosen (filled + check), other (greyed), sending. */
enum class OptionLook { IDLE, CHOSEN, OTHER, SENDING }

/**
 * The state of one option widget on the phone. [pending] is the text this phone just tapped and the
 * desktop has not confirmed yet. The desktop's selectedText (executed) beats the ledger (claimed).
 */
data class OptionView(val looks: List<OptionLook>, val chosen: String?, val status: String?, val locked: Boolean)

fun optionView(option: SyncedOption, record: InteractionRecord?, pending: String?, clock: (Double) -> String): OptionView {
    val chosen = option.selectedText ?: record?.answer ?: pending
    val done = option.selectedText != null || record?.by == "desktop"
    val looks = option.options.map { label ->
        when {
            chosen == null -> OptionLook.IDLE
            label != chosen -> OptionLook.OTHER
            done -> OptionLook.CHOSEN
            else -> OptionLook.SENDING
        }
    }
    val status = when {
        chosen == null -> null
        record?.by == "desktop" -> "在电脑上选的 · ${clock(record.at)}"
        option.selectedText == null -> "发送中…"
        record != null -> "已在手机上选择 · 电脑已执行 · ${clock(record.at)}"
        else -> "已在电脑上选择"
    }
    return OptionView(looks, chosen, status, locked = chosen != null)
}

/** 「已允许一次」 etc. for a decided approval. */
fun decisionLabel(decision: String): String = when (decision) {
    "allow_once" -> "已允许一次"
    "allow_session" -> "本次会话已允许"
    "allow_always" -> "已总是允许"
    "deny" -> "已拒绝"
    "deny_always" -> "已总是拒绝"
    else -> decision
}

fun sourceLabel(record: InteractionRecord): String = if (record.by == "phone") "你在手机上点的" else "在电脑上点的"
