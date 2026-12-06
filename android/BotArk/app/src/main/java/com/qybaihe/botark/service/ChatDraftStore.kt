package com.qybaihe.botark.service

import com.qybaihe.botark.model.MobileOutboundAttachment
import java.io.File
import java.net.URLEncoder
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.flow.update
import kotlinx.coroutines.launch
import kotlinx.coroutines.sync.Mutex
import kotlinx.coroutines.sync.withLock
import kotlinx.serialization.Serializable
import kotlinx.serialization.json.Json

/** #93: what was typed in one conversation and not sent yet. [savedAt] is epoch ms. */
@Serializable
data class ChatDraft(
    val botId: String,
    val text: String = "",
    val attachments: List<MobileOutboundAttachment> = emptyList(),
    val savedAt: Long = 0
) {
    val isEmpty: Boolean get() = text.isBlank() && attachments.isEmpty()
}

/**
 * #93 draft kept per conversation (key = bot id), one JSON file each under [dir] (app-private storage),
 * so it survives leaving the chat, switching bots and the process being killed. An empty draft deletes its file.
 */
class ChatDraftStore(private val dir: File) {
    /** Own scope: a write started as the chat closes must outlive that screen. */
    private val scope = CoroutineScope(SupervisorJob() + Dispatchers.IO)
    private val json = Json { ignoreUnknownKeys = true }
    private val lock = Mutex()
    private val _drafts = MutableStateFlow<Map<String, ChatDraft>?>(null)

    /** null until [load] has read the folder once. */
    val drafts: StateFlow<Map<String, ChatDraft>?> = _drafts.asStateFlow()

    private fun fileFor(botId: String) = File(dir, URLEncoder.encode(botId, "UTF-8") + ".json")

    fun readAll(): Map<String, ChatDraft> =
        dir.listFiles { f -> f.name.endsWith(".json") }.orEmpty()
            .mapNotNull { f -> runCatching { json.decodeFromString<ChatDraft>(f.readText()) }.getOrNull() }
            .filterNot { it.isEmpty }
            .associateBy { it.botId }

    fun write(draft: ChatDraft) {
        val file = fileFor(draft.botId)
        if (draft.isEmpty) { file.delete(); return }
        dir.mkdirs()
        val tmp = File(dir, file.name + ".tmp")
        tmp.writeText(json.encodeToString(ChatDraft.serializer(), draft))
        if (!tmp.renameTo(file)) { file.delete(); tmp.renameTo(file) }
    }

    fun load() {
        scope.launch { lock.withLock { _drafts.value = readAll() } }
    }

    /** Updates memory now (list rows follow at once) and writes the file in the background. */
    fun put(draft: ChatDraft) {
        _drafts.update { old ->
            val m = old.orEmpty().toMutableMap()
            if (draft.isEmpty) m.remove(draft.botId) else m[draft.botId] = draft
            m
        }
        // Writes whatever is newest in memory, so two quick saves landing out of order still end on the last one.
        scope.launch { lock.withLock { runCatching { write(_drafts.value?.get(draft.botId) ?: ChatDraft(draft.botId)) } } }
    }

    /** 同步页「清除全部本机数据」 also drops every draft. */
    fun clearAll() {
        _drafts.value = emptyMap()
        scope.launch { lock.withLock { dir.listFiles().orEmpty().forEach { it.delete() } } }
    }
}
