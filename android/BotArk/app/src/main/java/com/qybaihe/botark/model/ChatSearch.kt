package com.qybaihe.botark.model

/** #93 in-chat search: one hit = one occurrence; [occurrence] counts from 0 inside its message. */
data class SearchHit(val messageIndex: Int, val messageId: String, val occurrence: Int)

/** Every case-insensitive occurrence of [query] in [text], left to right, not overlapping. */
fun hitRanges(text: String, query: String): List<IntRange> {
    if (query.isEmpty()) return emptyList()
    val out = mutableListOf<IntRange>()
    var i = text.indexOf(query, 0, ignoreCase = true)
    while (i >= 0) {
        out.add(i until i + query.length)
        i = text.indexOf(query, i + query.length, ignoreCase = true)
    }
    return out
}

/**
 * Hits over the conversation in display order; recalled messages are skipped (their text is not shown).
 * [textOf] is what the screen shows for a message (the chat passes the rendered Markdown text).
 */
fun findHits(messages: List<SyncedMessage>, query: String, textOf: (SyncedMessage) -> String = { it.text }): List<SearchHit> {
    val q = query.trim()
    if (q.isEmpty()) return emptyList()
    return messages.flatMapIndexed { idx, m ->
        if (m.recalled) emptyList() else List(hitRanges(textOf(m), q).size) { SearchHit(idx, m.id, it) }
    }
}

/** Next / previous hit index with wrap-around; -1 when there are no hits. */
fun stepHit(current: Int, total: Int, forward: Boolean): Int = when {
    total <= 0 -> -1
    current !in 0 until total -> if (forward) 0 else total - 1
    forward -> (current + 1) % total
    else -> (current - 1 + total) % total
}
