package com.qybaihe.botark

import androidx.compose.ui.text.AnnotatedString
import androidx.compose.ui.text.SpanStyle
import androidx.compose.ui.text.font.FontWeight
import com.qybaihe.botark.model.SearchHit
import com.qybaihe.botark.model.SyncedMessage
import com.qybaihe.botark.model.findHits
import com.qybaihe.botark.model.hitRanges
import com.qybaihe.botark.model.stepHit
import com.qybaihe.botark.ui.markdown.highlighted
import com.qybaihe.botark.ui.markdown.searchableText
import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Test

class ChatSearchTest {
    private fun msg(id: String, text: String, user: Boolean = false, recalled: Boolean = false) =
        SyncedMessage(id = id, botId = "b", role = if (user) "user" else "assistant", text = text, recalled = recalled)

    @Test
    fun rangesAreCaseInsensitiveAndDoNotOverlap() {
        assertEquals(listOf(0..1, 5..6), hitRanges("PR 和 pr", "pr"))
        assertEquals(listOf(0..1, 2..3), hitRanges("aaaa", "aa"))
        assertTrue(hitRanges("周报", "").isEmpty())
    }

    @Test
    fun hitsAreCountedPerOccurrenceInOrderSkippingRecalled() {
        val ms = listOf(
            msg("1", "把周报整理成网页", user = true),
            msg("2", "整理好了"),
            msg("3", "周报第二节，周报标题"),
            msg("4", "周报", recalled = true),
            msg("5", "下周报也这样", user = true)
        )
        assertEquals(
            listOf(SearchHit(0, "1", 0), SearchHit(2, "3", 0), SearchHit(2, "3", 1), SearchHit(4, "5", 0)),
            findHits(ms, " 周报 ")
        )
        assertTrue(findHits(ms, "   ").isEmpty())
    }

    @Test
    fun searchLooksAtRenderedTextNotMarkdownMarks() {
        val ms = listOf(msg("1", "**加粗**里的字\n\n| 列 | 值 |\n|---|---|\n| a | **b** |"), msg("2", "你说 **重点**", user = true))
        val shown: (SyncedMessage) -> String = { searchableText(it.text, it.isUser) }
        // Bold marks are not on screen, so 「**」 finds nothing; table cells are searched too.
        assertTrue(findHits(ms, "**", shown).isEmpty())
        assertEquals(1, findHits(ms, "b", shown).size)
        assertEquals("加粗里的字\n列\n值\na\nb", searchableText(ms[0].text, isUser = false))
        assertEquals("你说 重点", searchableText(ms[1].text, isUser = true))
    }

    @Test
    fun stepWrapsAround() {
        assertEquals(-1, stepHit(-1, 0, true))
        assertEquals(0, stepHit(-1, 3, true))
        assertEquals(2, stepHit(-1, 3, false))
        assertEquals(0, stepHit(2, 3, true))
        assertEquals(2, stepHit(0, 3, false))
        assertEquals(1, stepHit(0, 3, true))
    }

    @Test
    fun highlightMarksEveryHitAndOneStrong() {
        val weak = SpanStyle(fontWeight = FontWeight.Light)
        val strong = SpanStyle(fontWeight = FontWeight.Bold)
        val out = AnnotatedString("周报，周报，周报").highlighted("周报", 1, weak, strong)
        assertEquals(3, out.spanStyles.size)
        assertEquals(listOf(weak, strong, weak), out.spanStyles.sortedBy { it.start }.map { it.item })
        assertEquals(3, out.spanStyles.first { it.item == strong }.start)
    }
}
