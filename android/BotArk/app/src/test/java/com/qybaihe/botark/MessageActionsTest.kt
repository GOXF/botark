package com.qybaihe.botark

import com.qybaihe.botark.model.MessageAction
import com.qybaihe.botark.model.MobileSendCommand
import com.qybaihe.botark.model.SyncedMessage
import com.qybaihe.botark.model.WorkspaceSnapshot
import com.qybaihe.botark.model.answeredAsk
import com.qybaihe.botark.model.menuActions
import com.qybaihe.botark.model.quoteAuthor
import com.qybaihe.botark.model.quoteSnippet
import com.qybaihe.botark.model.quotedOutboundText
import kotlinx.serialization.encodeToString
import kotlinx.serialization.json.Json
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test

class MessageActionsTest {
    private val u1 = SyncedMessage("u1", "b", role = "user", text = "用 Gemini\n  查下数据来源")
    private val a1 = SyncedMessage("a1", "b", role = "bot", text = "数据来源有三处")
    private val u2 = SyncedMessage("u2", "b", role = "user", text = "被撤回的", recalled = true)
    private val a2 = SyncedMessage("a2", "b", role = "bot", text = "回答被撤回的")

    @Test
    fun quoteJoinMatchesDesktop() {
        assertEquals("用 Gemini 查下数据来源", quoteSnippet(u1.text))
        assertEquals("> 第一行\n> 第二行\n\n我的回复", quotedOutboundText("第一行\n第二行", "我的回复"))
        assertEquals(2000, quoteSnippet("字".repeat(3000)).length)
    }

    @Test
    fun menuHasRecallOnlyOnOwnMessages() {
        assertEquals(
            listOf(MessageAction.COPY, MessageAction.QUOTE, MessageAction.RESEND, MessageAction.RECALL),
            menuActions(u1, canResend = true, canRecall = true)
        )
        assertEquals(listOf(MessageAction.COPY, MessageAction.QUOTE, MessageAction.RESEND), menuActions(a1, canResend = true, canRecall = true))
        assertEquals(listOf(MessageAction.COPY, MessageAction.QUOTE), menuActions(u1, canResend = false, canRecall = false))
    }

    @Test
    fun botResendTargetsTheAskItAnswered() {
        val list = listOf(u1, a1, u2, a2)
        assertEquals("u1", answeredAsk(list, "a1")?.id)
        assertEquals("u1", answeredAsk(list, "a2")?.id) // the recalled ask is skipped
        assertNull(answeredAsk(list, "missing"))
        assertEquals("你", quoteAuthor(list, "u1", "Gemini"))
        assertEquals("Gemini", quoteAuthor(list, "a1", "Gemini"))
        assertEquals("你", quoteAuthor(listOf(u1.copy(id = "grok_u_9")), "9", "Grok"))
    }

    @Test
    fun sendCommandOmitsQuoteForOlderDesktops() {
        val json = Json { ignoreUnknownKeys = true }
        assertEquals("""{"text":"hi","clientMessageId":"c1"}""", json.encodeToString(MobileSendCommand("hi", "c1")))
        val quoted = json.encodeToString(MobileSendCommand("hi", "c1", replyToId = "a1", replyQuote = "原文"))
        assertTrue(quoted.contains("\"replyToId\":\"a1\"") && quoted.contains("\"replyQuote\":\"原文\""))
    }

    @Test
    fun snapshotReadsQuoteAndRecallAndOldDesktopsDefault() {
        val json = Json { ignoreUnknownKeys = true }
        val snap = json.decodeFromString<WorkspaceSnapshot>(
            """{"messages":{"b":[{"id":"u","botId":"b","role":"user","text":"x","replyToId":"a","replyQuote":"q","recalled":true},{"id":"v","botId":"b","role":"user","text":"y"}]}}"""
        )
        val (u, v) = snap.messages.getValue("b")
        assertEquals("q", u.replyQuote)
        assertTrue(u.recalled)
        assertFalse(v.recalled)
        assertNull(v.replyQuote)
    }
}
