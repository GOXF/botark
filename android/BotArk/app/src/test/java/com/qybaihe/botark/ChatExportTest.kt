package com.qybaihe.botark

import com.qybaihe.botark.model.ExportOptions
import com.qybaihe.botark.model.ExportRange
import com.qybaihe.botark.model.SyncedMediaPart
import com.qybaihe.botark.model.SyncedMessage
import com.qybaihe.botark.model.exportFileName
import com.qybaihe.botark.model.exportMarkdown
import com.qybaihe.botark.model.exportSelection
import java.time.Instant
import java.time.ZoneId
import org.junit.Assert.assertEquals
import org.junit.Test

class ChatExportTest {
    private val zone = ZoneId.of("Asia/Shanghai")
    private val now = Instant.parse("2026-12-06T13:30:00Z") // 21:30 北京
    private fun at(iso: String) = Instant.parse(iso).toEpochMilli().toDouble()
    private fun msg(id: String, text: String, time: Double, user: Boolean = false, media: List<SyncedMediaPart>? = null, recalled: Boolean = false) =
        SyncedMessage(id = id, botId = "b", role = if (user) "user" else "assistant", text = text, createdAt = time, media = media, recalled = recalled)

    private val ms = listOf(
        msg("1", "昨天的话", at("2026-12-05T15:00:00Z"), user = true), // 12-05 23:00 北京
        msg("2", "撤回了", at("2026-12-06T11:00:00Z"), user = true, recalled = true),
        msg("3", "把周报整理成网页和 PDF", at("2026-12-06T12:12:00Z"), user = true),
        msg("4", "整理好了", at("2026-12-06T12:13:00Z"), media = listOf(SyncedMediaPart("file", "data:application/pdf;base64,AA", "周报.pdf")))
    )

    @Test
    fun rangesKeepTheRightMessages() {
        assertEquals(listOf("1", "3", "4"), exportSelection(ms, ExportRange.ALL, now, zone).map { it.id })
        assertEquals(listOf("3", "4"), exportSelection(ms, ExportRange.TODAY, now, zone).map { it.id })
        val many = (1..60).map { msg("m$it", "x", at("2026-12-06T01:00:00Z")) }
        assertEquals((11..60).map { "m$it" }, exportSelection(many, ExportRange.LAST_50, now, zone).map { it.id })
    }

    @Test
    fun markdownWithTimesAndFileNames() {
        val md = exportMarkdown("Gemini 研究员", ms, ExportOptions(ExportRange.TODAY), now, zone, "北京")
        assertEquals(
            "# Gemini 研究员\n> 导出于 2026-12-06 21:30 北京\n\n" +
                "**你** · 12-06 20:12\n把周报整理成网页和 PDF\n\n" +
                "**Gemini 研究员** · 12-06 20:13\n整理好了\n附件：周报.pdf\n",
            md
        )
    }

    @Test
    fun markdownWithoutTimesOrFileNames() {
        val md = exportMarkdown("G", ms.takeLast(1), ExportOptions(ExportRange.ALL, withTime = false, withFileNames = false), now, zone, "北京")
        assertEquals("# G\n> 导出于 2026-12-06 21:30 北京\n\n**G**\n整理好了\n", md)
    }

    @Test
    fun fileNameDropsSpacesAndBadCharacters() {
        assertEquals("Gemini研究员-20261206.md", exportFileName("Gemini 研究员", now, zone))
        assertEquals("ab-20261206.md", exportFileName("a/b:", now, zone))
        assertEquals("会话-20261206.md", exportFileName("  ", now, zone))
    }
}
