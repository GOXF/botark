package com.qybaihe.botark.model

import java.time.Instant
import java.time.ZoneId
import java.time.format.DateTimeFormatter

/** #93 export ranges, as the sheet's segmented control offers them. */
enum class ExportRange { ALL, LAST_50, TODAY }

data class ExportOptions(val range: ExportRange = ExportRange.ALL, val withTime: Boolean = true, val withFileNames: Boolean = true)

/** Messages the range keeps, in order. Recalled ones are left out (they are not shown either). */
fun exportSelection(messages: List<SyncedMessage>, range: ExportRange, now: Instant, zone: ZoneId): List<SyncedMessage> {
    val shown = messages.filterNot { it.recalled }
    return when (range) {
        ExportRange.ALL -> shown
        ExportRange.LAST_50 -> shown.takeLast(50)
        ExportRange.TODAY -> {
            val today = now.atZone(zone).toLocalDate()
            shown.filter { it.createdAt > 0 && Instant.ofEpochMilli(it.createdAt.toLong()).atZone(zone).toLocalDate() == today }
        }
    }
}

private val STAMP = DateTimeFormatter.ofPattern("MM-dd HH:mm")
private val FULL = DateTimeFormatter.ofPattern("yyyy-MM-dd HH:mm")
private val DAY = DateTimeFormatter.ofPattern("yyyyMMdd")

/** The Markdown text that is saved or shared. [zoneLabel] names the clock, e.g. 「北京」. */
fun exportMarkdown(
    botName: String,
    messages: List<SyncedMessage>,
    options: ExportOptions,
    now: Instant,
    zone: ZoneId,
    zoneLabel: String
): String = buildString {
    append("# ").append(botName).append('\n')
    append("> 导出于 ").append(FULL.format(now.atZone(zone))).append(' ').append(zoneLabel).append('\n')
    exportSelection(messages, options.range, now, zone).forEach { m ->
        append('\n')
        append("**").append(if (m.isUser) "你" else botName).append("**")
        if (options.withTime && m.createdAt > 0) {
            append(" · ").append(STAMP.format(Instant.ofEpochMilli(m.createdAt.toLong()).atZone(zone)))
        }
        append('\n')
        if (m.text.isNotEmpty()) append(m.text).append('\n')
        if (options.withFileNames) {
            m.media.orEmpty().forEach { part ->
                val name = part.name?.takeIf { it.isNotBlank() } ?: part.path.substringAfterLast('/').takeIf { !it.startsWith("data:") && it.isNotBlank() } ?: part.kind
                append("附件：").append(name).append('\n')
            }
        }
    }
}

/** 「Gemini研究员-20261206.md」: spaces and characters a file name can't hold are dropped. */
fun exportFileName(botName: String, now: Instant, zone: ZoneId): String {
    val safe = botName.replace(Regex("""[\s\\/:*?"<>|]"""), "").ifBlank { "会话" }
    return "$safe-${DAY.format(now.atZone(zone))}.md"
}
