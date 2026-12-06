package com.qybaihe.botark.ui.markdown

/**
 * #92: the Markdown subset bot replies use — headings, lists, fenced code, tables,
 * block quotes, rules — plus inline bold / code / links. Small hand-written parser
 * (no new dependency); anything it doesn't know stays as paragraph text.
 */
sealed interface MdBlock {
    data class Heading(val level: Int, val text: String) : MdBlock
    data class Paragraph(val text: String) : MdBlock
    /** [marker] is "•" for bullets, "3." for ordered items; [depth] counts nesting from 0. */
    data class ListItem(val marker: String, val text: String, val depth: Int) : MdBlock
    data class Code(val lang: String, val code: String) : MdBlock
    /** First row is the header. Rows are padded to the header width. */
    data class Table(val rows: List<List<String>>) : MdBlock
    data class Quote(val text: String) : MdBlock
    data object Rule : MdBlock
}

sealed interface MdInline {
    data class Text(val text: String, val bold: Boolean = false, val code: Boolean = false) : MdInline
    /** Only http(s) targets become links; [url] is already checked. */
    data class Link(val label: String, val url: String, val bold: Boolean = false) : MdInline
}

private val FENCE = Regex("""^\s*(```|~~~)\s*([\w+#.-]*)\s*$""")
private val HEADING = Regex("""^\s{0,3}(#{1,6})\s+(.*?)\s*#*\s*$""")
private val LIST = Regex("""^(\s*)([-*+]|\d{1,9}[.)])\s+(.*)$""")
private val QUOTE = Regex("""^\s{0,3}>\s?(.*)$""")
private val RULE = Regex("""^\s{0,3}([-*_])(\s*\1){2,}\s*$""")
private val TABLE_SEP = Regex("""^\s*\|?\s*:?-+:?\s*(\|\s*:?-+:?\s*)*\|?\s*$""")

fun parseMarkdown(source: String): List<MdBlock> {
    val lines = source.replace("\r\n", "\n").split('\n')
    val out = mutableListOf<MdBlock>()
    val para = mutableListOf<String>()
    fun flush() {
        if (para.isNotEmpty()) out.add(MdBlock.Paragraph(para.joinToString("\n")))
        para.clear()
    }
    var i = 0
    while (i < lines.size) {
        val line = lines[i]
        val fence = FENCE.matchEntire(line)
        if (fence != null) {
            flush()
            val mark = fence.groupValues[1]
            val body = mutableListOf<String>()
            i++
            while (i < lines.size && lines[i].trim() != mark) body.add(lines[i++])
            i++ // closing fence (or end of text)
            out.add(MdBlock.Code(fence.groupValues[2], body.joinToString("\n")))
            continue
        }
        if (line.isBlank()) { flush(); i++; continue }
        if (line.contains('|') && i + 1 < lines.size && lines[i + 1].contains('-') && TABLE_SEP.matches(lines[i + 1])) {
            flush()
            val rows = mutableListOf(splitRow(line))
            i += 2
            while (i < lines.size && lines[i].contains('|') && lines[i].isNotBlank()) rows.add(splitRow(lines[i++]))
            val width = rows.first().size
            out.add(MdBlock.Table(rows.map { r -> List(width) { c -> r.getOrElse(c) { "" } } }))
            continue
        }
        if (RULE.matches(line)) { flush(); out.add(MdBlock.Rule); i++; continue }
        val heading = HEADING.matchEntire(line)
        if (heading != null) {
            flush()
            out.add(MdBlock.Heading(heading.groupValues[1].length, heading.groupValues[2]))
            i++
            continue
        }
        if (QUOTE.matches(line)) {
            flush()
            val body = mutableListOf<String>()
            while (i < lines.size) {
                val q = QUOTE.matchEntire(lines[i]) ?: break
                body.add(q.groupValues[1]); i++
            }
            out.add(MdBlock.Quote(body.joinToString("\n").trim()))
            continue
        }
        val item = LIST.matchEntire(line)
        if (item != null) {
            flush()
            val raw = item.groupValues[2]
            val marker = if (raw[0].isDigit()) raw.dropLast(1) + "." else "•"
            val depth = item.groupValues[1].replace("\t", "    ").length / 2
            out.add(MdBlock.ListItem(marker, item.groupValues[3], depth.coerceAtMost(4)))
            i++
            continue
        }
        para.add(line)
        i++
    }
    flush()
    return out
}

private fun splitRow(line: String): List<String> {
    var s = line.trim()
    if (s.startsWith('|')) s = s.drop(1)
    if (s.endsWith('|') && !s.endsWith("\\|")) s = s.dropLast(1)
    return s.replace("\\|", "\u0000").split('|').map { it.replace('\u0000', '|').trim() }
}

private val HTTP = Regex("""^https?://\S+$""", RegexOption.IGNORE_CASE)
private val BARE_LINK = Regex("""https?://[^\s<>()\[\]{}"'，。！？、；：）】]+""", RegexOption.IGNORE_CASE)
private val MD_LINK = Regex("""\[([^\]\n]+)]\(([^)\s]+)\)""")

/** Bold (**x**), code (`x`), [label](url) and bare links. Non-http(s) targets stay plain text. */
fun parseInline(raw: String): List<MdInline> {
    val out = mutableListOf<MdInline>()
    var last = 0
    for (m in CODE_SPAN.findAll(raw)) {
        plainInline(raw.substring(last, m.range.first), out)
        out.add(MdInline.Text(m.groupValues[1], code = true))
        last = m.range.last + 1
    }
    plainInline(raw.substring(last), out)
    return merge(out)
}

private val CODE_SPAN = Regex("`([^`\n]+)`")

private fun plainInline(text: String, out: MutableList<MdInline>) {
    text.split("**").forEachIndexed { bi, part -> linkify(part, bi % 2 == 1, out) }
}

private fun linkify(part: String, bold: Boolean, out: MutableList<MdInline>) {
    var last = 0
    val hits = (MD_LINK.findAll(part).map { it to true } + BARE_LINK.findAll(part).map { it to false })
        .sortedBy { it.first.range.first }
    for ((m, isMd) in hits) {
        if (m.range.first < last) continue
        if (m.range.first > last) out.add(MdInline.Text(part.substring(last, m.range.first), bold))
        if (isMd) {
            val label = m.groupValues[1]
            val url = m.groupValues[2]
            out.add(if (HTTP.matches(url)) MdInline.Link(label, url, bold) else MdInline.Text(label, bold))
            last = m.range.last + 1
        } else {
            val url = m.value.trimEnd('.', ',', ';', ':', '!', '?')
            out.add(MdInline.Link(url, url, bold))
            last = m.range.first + url.length
        }
    }
    if (last < part.length) out.add(MdInline.Text(part.substring(last), bold))
}

private fun merge(list: List<MdInline>): List<MdInline> {
    val out = mutableListOf<MdInline>()
    for (x in list) {
        val prev = out.lastOrNull()
        if (x is MdInline.Text && prev is MdInline.Text && prev.bold == x.bold && prev.code == x.code) {
            out[out.lastIndex] = prev.copy(text = prev.text + x.text)
        } else if (!(x is MdInline.Text && x.text.isEmpty())) out.add(x)
    }
    return out
}
