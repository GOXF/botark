package com.qybaihe.botark.ui.markdown

import androidx.compose.ui.text.AnnotatedString
import androidx.compose.ui.text.SpanStyle
import com.qybaihe.botark.model.hitRanges

/**
 * #93 in-chat search inside a rendered message. Hits are counted on the text the user sees
 * (Markdown marks stripped), segment by segment in reading order, so 「第 i 个」 matches the screen.
 * [strong] is the current hit's number inside this message, -1 when the current hit is elsewhere.
 */
data class Highlight(val query: String, val strong: Int = -1, val weak: SpanStyle, val strongStyle: SpanStyle)

private fun plainInline(raw: String): String = parseInline(raw).joinToString("") {
    when (it) { is MdInline.Text -> it.text; is MdInline.Link -> it.label }
}

/** Visible strings of one block, in reading order (table: row by row). */
internal fun blockSegments(block: MdBlock): List<String> = when (block) {
    is MdBlock.Heading -> listOf(plainInline(block.text))
    is MdBlock.Paragraph -> listOf(plainInline(block.text))
    is MdBlock.ListItem -> listOf(plainInline(block.text))
    is MdBlock.Quote -> listOf(plainInline(block.text))
    is MdBlock.Code -> listOf(block.code)
    is MdBlock.Table -> block.rows.flatten().map(::plainInline)
    MdBlock.Rule -> emptyList()
}

/** What search looks through: bot replies as rendered Markdown, the user's own text as its inline rendering. */
fun searchableText(text: String, isUser: Boolean): String =
    if (isUser) plainInline(text) else parseMarkdown(text).flatMap(::blockSegments).joinToString("\n")

/** Running hit count before each block's first segment (same order as [searchableText]). */
internal fun segmentStarts(blocks: List<MdBlock>, query: String): List<List<Int>> {
    var n = 0
    return blocks.map { b -> blockSegments(b).map { s -> n.also { n += hitRanges(s, query).size } } }
}

/** Tints every hit; the one numbered [strongLocal] (counted in this string) gets the strong style. */
fun AnnotatedString.highlighted(query: String, strongLocal: Int, weak: SpanStyle, strong: SpanStyle): AnnotatedString {
    val ranges = hitRanges(text, query)
    if (ranges.isEmpty()) return this
    return AnnotatedString.Builder(this).apply {
        ranges.forEachIndexed { i, r -> addStyle(if (i == strongLocal) strong else weak, r.first, r.last + 1) }
    }.toAnnotatedString()
}
