package com.qybaihe.botark.viewmodel

import com.qybaihe.botark.model.InteractionRecord
import com.qybaihe.botark.model.PairedDesktopInfo
import com.qybaihe.botark.model.SessionSummary
import com.qybaihe.botark.model.SyncedBot
import com.qybaihe.botark.model.SyncedMessage
import com.qybaihe.botark.model.SyncedOption
import com.qybaihe.botark.model.optionKey
import com.qybaihe.botark.service.DesktopBridgeClient
import com.qybaihe.botark.service.DesktopBridgeException
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Job
import kotlinx.coroutines.delay
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.flow.update
import kotlinx.coroutines.launch

/** A past session the phone is reading; the desktop stays on its own current session (#94). */
data class ViewingSession(
    val sessionId: String,
    val title: String,
    val messages: List<SyncedMessage> = emptyList(),
    /** Index of the first loaded message on the desktop; > 0 means older ones remain. */
    val start: Int = 0,
    val loading: Boolean = true
)

data class SessionsUi(
    val botId: String? = null,
    val sessions: List<SessionSummary> = emptyList(),
    val total: Int = 0,
    val nextOffset: Int? = null,
    val query: String = "",
    val loading: Boolean = false,
    val activeSessionId: String? = null,
    /** Last known title per session id, for the top bar. */
    val titles: Map<String, String> = emptyMap(),
    val viewing: Map<String, ViewingSession> = emptyMap(),
    /** optionKey → text this phone tapped, until the desktop answers. */
    val pendingPicks: Map<String, String> = emptyMap(),
    /** First answers the desktop returned or pushed (also in snapshot.interactions). */
    val records: Map<String, InteractionRecord> = emptyMap(),
    val error: String? = null
)

/** #94 phone side of past sessions and option picks. Kept out of BotArkViewModel (already over 400 lines). */
class SessionsController(
    private val scope: CoroutineScope,
    private val bridge: DesktopBridgeClient,
    private val desktop: () -> PairedDesktopInfo?
) {
    private val _state = MutableStateFlow(SessionsUi())
    val state: StateFlow<SessionsUi> = _state.asStateFlow()
    private var listJob: Job? = null
    private var historyJob: Job? = null

    fun clearError() = _state.update { it.copy(error = null) }

    fun noteRecord(key: String, record: InteractionRecord) = _state.update { it.copy(records = it.records + (key to record)) }

    /** Loads the first page for [botId] (also fills the top bar title). */
    fun open(botId: String, query: String = _state.value.query.takeIf { _state.value.botId == botId }.orEmpty()) {
        val d = desktop() ?: return
        listJob?.cancel()
        _state.update { it.copy(botId = botId, query = query, loading = true, sessions = if (it.botId == botId) it.sessions else emptyList()) }
        listJob = scope.launch {
            if (query.isNotEmpty()) delay(300)
            guard {
                val page = bridge.listSessions(d, botId, 0, query)
                _state.update { st ->
                    st.copy(
                        sessions = page.sessions, total = page.total, nextOffset = page.nextOffset, loading = false,
                        activeSessionId = page.activeSessionId,
                        titles = st.titles + page.sessions.associate { it.id to it.title }
                    )
                }
            }
            _state.update { it.copy(loading = false) }
        }
    }

    fun search(botId: String, query: String) = open(botId, query)

    fun loadMore() {
        val st = _state.value
        val botId = st.botId ?: return
        val offset = st.nextOffset ?: return
        val d = desktop() ?: return
        if (st.loading) return
        _state.update { it.copy(loading = true) }
        listJob = scope.launch {
            guard {
                val page = bridge.listSessions(d, botId, offset, st.query)
                _state.update { s ->
                    s.copy(
                        sessions = (s.sessions + page.sessions).distinctBy { it.id }, nextOffset = page.nextOffset, total = page.total,
                        titles = s.titles + page.sessions.associate { it.id to it.title }
                    )
                }
            }
            _state.update { it.copy(loading = false) }
        }
    }

    /** Open a session: the current one returns to the live chat; another is fetched from the desktop. */
    fun view(bot: SyncedBot, session: SessionSummary) {
        if (session.id == bot.activeSessionId) return leave(bot.id)
        val d = desktop() ?: return
        historyJob?.cancel()
        _state.update { it.copy(viewing = it.viewing + (bot.id to ViewingSession(session.id, session.title))) }
        historyJob = scope.launch {
            guard { bridge.setViewing(d, bot.id, session.id) }
            guard {
                val page = bridge.loadHistory(d, bot.id, session.id, before = null)
                updateViewing(bot.id, session.id) { it.copy(messages = page.messages, start = page.start, loading = false) }
            }
            updateViewing(bot.id, session.id) { it.copy(loading = false) }
        }
    }

    /** Scrolled to the top of a past session: fetch the page before it. */
    fun loadOlder(botId: String) {
        val v = _state.value.viewing[botId] ?: return
        val d = desktop() ?: return
        if (v.loading || v.start <= 0) return
        updateViewing(botId, v.sessionId) { it.copy(loading = true) }
        historyJob = scope.launch {
            guard {
                val page = bridge.loadHistory(d, botId, v.sessionId, before = v.start)
                updateViewing(botId, v.sessionId) { cur ->
                    val seen = cur.messages.mapTo(hashSetOf()) { it.id }
                    cur.copy(messages = page.messages.filterNot { it.id in seen } + cur.messages, start = page.start)
                }
            }
            updateViewing(botId, v.sessionId) { it.copy(loading = false) }
        }
    }

    fun leave(botId: String) {
        if (_state.value.viewing[botId] == null) return
        historyJob?.cancel()
        _state.update { it.copy(viewing = it.viewing - botId) }
        val d = desktop() ?: return
        scope.launch { guard { bridge.setViewing(d, botId, null) } }
    }

    /** Tap on an option button. The desktop runs it unless it was answered first; either way we show the first answer. */
    fun pick(botId: String, message: SyncedMessage, option: SyncedOption, text: String, index: Int) {
        val d = desktop() ?: return _state.update { it.copy(error = "选项要连上电脑端才能点") }
        val key = optionKey(botId, message.id, option.widgetId)
        if (key in _state.value.pendingPicks) return
        _state.update { it.copy(pendingPicks = it.pendingPicks + (key to text)) }
        scope.launch {
            guard {
                val res = bridge.pickOption(d, botId, message.id, option.widgetId, text, index)
                res.record?.let { noteRecord(key, it) }
            }
            _state.update { it.copy(pendingPicks = it.pendingPicks - key) }
        }
    }

    private fun updateViewing(botId: String, sessionId: String, change: (ViewingSession) -> ViewingSession) =
        _state.update { st ->
            val v = st.viewing[botId]?.takeIf { it.sessionId == sessionId } ?: return@update st
            st.copy(viewing = st.viewing + (botId to change(v)))
        }

    private suspend fun guard(block: suspend () -> Unit) {
        try {
            block()
        } catch (e: CancellationException) {
            throw e
        } catch (e: DesktopBridgeException) {
            _state.update { it.copy(error = e.message ?: "电脑端没有响应") }
        } catch (_: Exception) {
            _state.update { it.copy(error = "电脑端没有响应") }
        }
    }
}
