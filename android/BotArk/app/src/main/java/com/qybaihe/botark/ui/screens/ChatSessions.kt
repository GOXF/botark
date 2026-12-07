package com.qybaihe.botark.ui.screens

import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.padding
import androidx.compose.runtime.Composable
import androidx.compose.runtime.DisposableEffect
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.getValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.unit.dp
import com.qybaihe.botark.model.InteractionRecord
import com.qybaihe.botark.model.PendingApprovalItem
import com.qybaihe.botark.model.SyncedBot
import com.qybaihe.botark.model.SyncedMessage
import com.qybaihe.botark.model.optionKey
import com.qybaihe.botark.model.optionView
import com.qybaihe.botark.viewmodel.BotArkUiState
import com.qybaihe.botark.viewmodel.SessionsController
import com.qybaihe.botark.viewmodel.SessionsUi
import com.qybaihe.botark.viewmodel.ViewingSession

/** #94 glue between ChatScreen and SessionsController (ChatScreen.kt stays under 400 lines). */
internal class ChatSessionsView(
    val ui: SessionsUi,
    val supported: Boolean,
    val viewing: ViewingSession?,
    val title: String?,
    val interactions: Map<String, InteractionRecord>
)

@Composable
internal fun chatSessionsView(controller: SessionsController?, state: BotArkUiState, bot: SyncedBot): ChatSessionsView? {
    if (controller == null) return null
    val ui by controller.state.collectAsState()
    val supported = state.snapshot.supportsSessions && state.connectionState.isBridgeConnected
    LaunchedEffect(bot.id, bot.activeSessionId, supported) { if (supported) controller.open(bot.id) }
    DisposableEffect(bot.id) { onDispose { controller.leave(bot.id) } }
    val viewing = ui.viewing[bot.id]
    val title = viewing?.title ?: bot.activeSessionId?.let { ui.titles[it] }
    return ChatSessionsView(ui, supported, viewing, title, state.snapshot.interactions + ui.records)
}

/** Answered approvals of this account from the last 30 minutes (not the ones still pending), newest last. */
internal fun answeredApprovals(view: ChatSessionsView?, accountId: String, pending: List<PendingApprovalItem>, nowMs: Long = System.currentTimeMillis()): List<InteractionRecord> {
    if (view == null) return emptyList()
    val prefix = "apv:$accountId:"
    val open = pending.mapTo(hashSetOf()) { it.approval.id }
    return view.interactions.filter { (k, r) -> k.startsWith(prefix) && k.removePrefix(prefix) !in open && nowMs - r.at < 30 * 60_000 }
        .values.sortedBy { it.at }.takeLast(3)
}

/** Option buttons and progress cards under a bot message. Past sessions show them read only. */
@Composable
internal fun MessageExtras(message: SyncedMessage, botId: String, view: ChatSessionsView?, controller: SessionsController?) {
    val options = message.options.orEmpty()
    val cards = message.cards.orEmpty()
    if (options.isEmpty() && cards.isEmpty()) return
    Column(verticalArrangement = Arrangement.spacedBy(8.dp), modifier = Modifier.padding(top = 6.dp)) {
        options.forEach { option ->
            val key = optionKey(botId, message.id, option.widgetId)
            val pv = optionView(option, view?.interactions?.get(key), view?.ui?.pendingPicks?.get(key), ::clockOf)
            val readOnly = view?.viewing != null || controller == null
            OptionButtons(option, if (readOnly) pv.copy(locked = true) else pv, onPick = { text, i -> controller?.pick(botId, message, option, text, i) })
        }
        cards.forEach { ProgressCardView(it) }
    }
}

@Composable
internal fun ChatSessionsSheet(controller: SessionsController, view: ChatSessionsView, bot: SyncedBot, canNew: Boolean, onNew: () -> Unit, onDismiss: () -> Unit) {
    val ui = view.ui
    SessionSwitcherSheet(
        botName = bot.name, sessions = ui.sessions, total = ui.total,
        currentId = view.viewing?.sessionId ?: bot.activeSessionId, query = ui.query,
        loading = ui.loading, hasMore = ui.nextOffset != null, canNew = canNew,
        onQuery = { controller.search(bot.id, it) },
        onNew = { onDismiss(); controller.leave(bot.id); onNew() },
        onOpen = { onDismiss(); controller.view(bot, it) },
        onLoadMore = controller::loadMore,
        onDismiss = onDismiss
    )
}
