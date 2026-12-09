package com.qybaihe.botark.ui.markdown

import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.horizontalScroll
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.IntrinsicSize
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxHeight
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.rounded.ContentCopy
import androidx.compose.material3.Icon
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.remember
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.text.AnnotatedString
import androidx.compose.ui.text.LinkAnnotation
import androidx.compose.ui.text.SpanStyle
import androidx.compose.ui.text.TextLinkStyles
import androidx.compose.ui.text.buildAnnotatedString
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextDecoration
import androidx.compose.ui.text.withLink
import androidx.compose.ui.text.withStyle
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.qybaihe.botark.ui.theme.ArkColors
import com.qybaihe.botark.ui.theme.ArkMonoFamily
import com.qybaihe.botark.ui.theme.ArkSansFamily

/** Inline spans → AnnotatedString; links call [onOpenLink] (already limited to http(s)). */
internal fun inlineAnnotated(raw: String, linkColor: Color, codeFill: Color, onOpenLink: (String) -> Unit): AnnotatedString =
    buildAnnotatedString {
        parseInline(raw).forEach { span ->
            when (span) {
                is MdInline.Text -> when {
                    span.code -> withStyle(SpanStyle(fontFamily = ArkMonoFamily, background = codeFill, fontSize = 12.5.sp)) { append(span.text) }
                    span.bold -> withStyle(SpanStyle(fontWeight = FontWeight.SemiBold)) { append(span.text) }
                    else -> append(span.text)
                }
                is MdInline.Link -> withLink(
                    LinkAnnotation.Clickable(
                        tag = span.url,
                        styles = TextLinkStyles(
                            SpanStyle(
                                color = linkColor,
                                textDecoration = TextDecoration.Underline,
                                fontWeight = if (span.bold) FontWeight.SemiBold else null
                            )
                        ),
                        linkInteractionListener = { onOpenLink(span.url) }
                    )
                ) { append(span.label) }
            }
        }
    }

/** A bot reply rendered as Markdown blocks (#92). Sizes follow docs/goxf-design.md. */
@Composable
fun MarkdownBody(
    text: String,
    onOpenLink: (String) -> Unit,
    onCopyCode: (String) -> Unit,
    modifier: Modifier = Modifier,
    /** #93 in-chat search tint; null when not searching. */
    highlight: Highlight? = null
) {
    val blocks = remember(text) { parseMarkdown(text) }
    val starts = remember(blocks, highlight?.query) { highlight?.let { segmentStarts(blocks, it.query) } }
    Column(verticalArrangement = Arrangement.spacedBy(6.dp), modifier = modifier) {
        blocks.forEachIndexed { i, b -> MdBlockView(b, onOpenLink, onCopyCode, highlight, starts?.getOrNull(i).orEmpty()) }
    }
}

@Composable
private fun MdBlockView(
    block: MdBlock,
    onOpenLink: (String) -> Unit,
    onCopyCode: (String) -> Unit,
    hl: Highlight? = null,
    starts: List<Int> = emptyList()
) {
    val p = ArkColors.current
    val tint: (AnnotatedString, Int) -> AnnotatedString = { s, seg ->
        if (hl == null) s else s.highlighted(hl.query, hl.strong - starts.getOrElse(seg) { 0 }, hl.weak, hl.strongStyle)
    }
    val fmtAt: (String, Int) -> AnnotatedString = { raw, seg -> tint(inlineAnnotated(raw, p.accent, p.subtleFill, onOpenLink), seg) }
    val fmt: (String) -> AnnotatedString = { raw -> fmtAt(raw, 0) }
    when (block) {
        is MdBlock.Heading -> {
            // Same steps as the approved mock: top heading 15 SemiBold, lower ones 14 SemiBold.
            val size = when (block.level) { 1 -> 16; 2, 3 -> 15; else -> 14 }
            Text(
                fmt(block.text), fontSize = size.sp, lineHeight = (size + 6).sp,
                fontWeight = FontWeight.SemiBold,
                fontFamily = ArkSansFamily, color = p.textPrimary
            )
        }
        is MdBlock.Paragraph -> BodyText(fmt(block.text), p.textPrimary)
        is MdBlock.ListItem -> Row(Modifier.padding(start = (block.depth * 14).dp)) {
            Text(
                block.marker, fontSize = 14.sp, lineHeight = 20.sp, fontFamily = ArkSansFamily, color = p.textSecondary,
                modifier = Modifier.width(if (block.marker.length > 2) 26.dp else 20.dp)
            )
            BodyText(fmt(block.text), p.textPrimary)
        }
        is MdBlock.Code -> CodeBlock(block, onCopyCode, tint(AnnotatedString(block.code), 0))
        is MdBlock.Table -> MdTable(block, fmtAt)
        is MdBlock.Quote -> Row(Modifier.height(IntrinsicSize.Min)) {
            Box(Modifier.width(3.dp).fillMaxHeight().clip(RoundedCornerShape(6.dp)).background(p.textTertiary))
            Text(
                fmt(block.text), fontSize = 14.sp, lineHeight = 20.sp, fontFamily = ArkSansFamily, color = p.textSecondary,
                modifier = Modifier.padding(start = 10.dp)
            )
        }
        MdBlock.Rule -> Box(Modifier.fillMaxWidth().height(0.8.dp).background(p.hairline))
    }
}

@Composable
private fun BodyText(text: AnnotatedString, color: Color) {
    Text(text, fontSize = 14.sp, lineHeight = 20.sp, fontFamily = ArkSansFamily, color = color)
}

@Composable
private fun CodeBlock(block: MdBlock.Code, onCopyCode: (String) -> Unit, shown: AnnotatedString) {
    val p = ArkColors.current
    Box(Modifier.fillMaxWidth().clip(RoundedCornerShape(8.dp)).background(p.subtleFill)) {
        Column(Modifier.padding(start = 12.dp, top = 8.dp, end = 44.dp, bottom = 10.dp)) {
            if (block.lang.isNotEmpty()) Text(block.lang, fontSize = 11.sp, fontFamily = ArkMonoFamily, color = p.textTertiary)
            Text(
                shown, fontSize = 12.sp, lineHeight = 18.sp, fontFamily = ArkMonoFamily, color = p.textPrimary,
                softWrap = false, modifier = Modifier.horizontalScroll(rememberScrollState())
            )
        }
        Box(
            contentAlignment = Alignment.Center,
            modifier = Modifier.align(Alignment.TopEnd).padding(6.dp).size(28.dp).clip(CircleShape)
                .background(p.surface).clickable { onCopyCode(block.code) }
        ) {
            Icon(Icons.Rounded.ContentCopy, "复制代码", tint = p.textSecondary, modifier = Modifier.size(15.dp))
        }
    }
}

/** Column width from the longest cell (CJK counts double), so wide tables scroll sideways. */
internal fun tableColumnWidths(rows: List<List<String>>): List<Int> {
    val cols = rows.firstOrNull()?.size ?: 0
    return List(cols) { c ->
        val longest = rows.maxOf { r -> r.getOrElse(c) { "" }.sumOf { ch -> if (ch.code > 0x2E80) 2L else 1L } }.toInt()
        (longest * 7 + 22).coerceIn(56, 200)
    }
}

@Composable
private fun MdTable(block: MdBlock.Table, fmtAt: (String, Int) -> AnnotatedString) {
    val p = ArkColors.current
    val widths = remember(block) { tableColumnWidths(block.rows) }
    Column {
        Row(
            Modifier.fillMaxWidth().clip(RoundedCornerShape(8.dp)).border(0.8.dp, p.hairline, RoundedCornerShape(8.dp))
                .horizontalScroll(rememberScrollState())
        ) {
            Column {
                block.rows.forEachIndexed { i, row ->
                    Row(Modifier.background(if (i == 0) p.subtleFill else p.surface)) {
                        row.forEachIndexed { j, cell ->
                            Text(
                                fmtAt(cell, i * row.size + j), fontSize = 13.sp, fontFamily = ArkSansFamily, maxLines = 1, softWrap = false,
                                fontWeight = if (i == 0) FontWeight.Medium else FontWeight.Normal,
                                color = if (i == 0) p.textSecondary else p.textPrimary,
                                modifier = Modifier.width(widths[j].dp).padding(horizontal = 10.dp, vertical = 7.dp)
                            )
                        }
                    }
                }
            }
        }
        if (widths.sum() > 280) {
            Text("表格可左右滑动 →", fontSize = 11.sp, fontFamily = ArkSansFamily, color = p.textTertiary, modifier = Modifier.padding(top = 4.dp))
        }
    }
}
