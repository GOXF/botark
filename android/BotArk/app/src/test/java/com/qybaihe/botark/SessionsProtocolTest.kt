package com.qybaihe.botark

import com.qybaihe.botark.model.InteractionRecord
import com.qybaihe.botark.model.MobileWsEnvelope
import com.qybaihe.botark.model.OptionLook
import com.qybaihe.botark.model.PairedDesktopInfo
import com.qybaihe.botark.model.SessionGroup
import com.qybaihe.botark.model.SessionSummary
import com.qybaihe.botark.model.SyncedOption
import com.qybaihe.botark.model.WorkspaceSnapshot
import com.qybaihe.botark.model.groupSessions
import com.qybaihe.botark.model.optionView
import com.qybaihe.botark.service.DesktopBridgeClient
import kotlinx.coroutines.runBlocking
import kotlinx.serialization.json.Json
import okhttp3.OkHttpClient
import okhttp3.Protocol
import okhttp3.Request
import okhttp3.Response
import okhttp3.ResponseBody.Companion.toResponseBody
import okio.Buffer
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test
import java.util.Calendar

/** #94: sessions grouping, option button states, snapshot compatibility and the new routes. */
class SessionsProtocolTest {
    private val json = Json { ignoreUnknownKeys = true }
    private val clock: (Double) -> String = { "20:52" }
    private val option = SyncedOption("w1", listOf("靠窗", "过道", "都行"))

    @Test
    fun groupsSessionsByLocalDay() {
        val now = Calendar.getInstance().apply { set(2026, Calendar.DECEMBER, 6, 21, 0, 0) }.timeInMillis
        val hour = 3_600_000.0
        val list = listOf(
            SessionSummary("a", "今天的", now - hour),
            SessionSummary("b", "昨天的", now - 24 * hour),
            SessionSummary("c", "更早的", now - 72 * hour)
        )
        val groups = groupSessions(list, now)
        assertEquals(listOf(SessionGroup.TODAY, SessionGroup.YESTERDAY, SessionGroup.EARLIER), groups.map { it.first })
        assertEquals(listOf("a", "b", "c"), groups.map { it.second.single().id })
    }

    @Test
    fun optionStatesFollowTheFirstAnswer() {
        val idle = optionView(option, null, null, clock)
        assertEquals(listOf(OptionLook.IDLE, OptionLook.IDLE, OptionLook.IDLE), idle.looks)
        assertFalse(idle.locked)
        assertNull(idle.status)

        val sending = optionView(option, null, "靠窗", clock)
        assertEquals(listOf(OptionLook.SENDING, OptionLook.OTHER, OptionLook.OTHER), sending.looks)
        assertEquals("发送中…", sending.status)
        assertTrue(sending.locked)

        val phone = InteractionRecord("靠窗", "phone", 0.0)
        val done = optionView(option.copy(selectedText = "靠窗"), phone, null, clock)
        assertEquals(OptionLook.CHOSEN, done.looks[0])
        assertEquals("已在手机上选择 · 电脑已执行 · 20:52", done.status)

        // The desktop clicked first: the phone shows the desktop's pick, not its own tap.
        val lost = optionView(option, InteractionRecord("过道", "desktop", 0.0), "靠窗", clock)
        assertEquals(listOf(OptionLook.OTHER, OptionLook.CHOSEN, OptionLook.OTHER), lost.looks)
        assertEquals("在电脑上选的 · 20:52", lost.status)
    }

    @Test
    fun oldAndNewSnapshotsBothDecode() {
        val old = json.decodeFromString<WorkspaceSnapshot>("""{"version":1,"messages":{"b":[{"id":"m","botId":"b","role":"bot","text":"hi"}]}}""")
        assertFalse(old.supportsSessions)
        assertNull(old.messages["b"]!!.single().options)
        val fresh = json.decodeFromString<WorkspaceSnapshot>(
            """{"version":1,"caps":["sessions-widgets","later-cap"],"interactions":{"opt:b:m:w":{"answer":"靠窗","by":"phone","at":1}},
               "messages":{"b":[{"id":"m","botId":"b","role":"bot","text":"选","options":[{"widgetId":"w","options":["靠窗"],"future":1}],
               "cards":[{"widgetId":"c","kind":"progress","title":"正在上传"}]}]}}"""
        )
        assertTrue(fresh.supportsSessions)
        assertEquals("靠窗", fresh.interactions["opt:b:m:w"]!!.answer)
        assertEquals("正在上传", fresh.messages["b"]!!.single().cards!!.single().title)
        val frame = json.decodeFromString<MobileWsEnvelope>("""{"type":"interaction","key":"apv:a:1","record":{"answer":"deny","by":"desktop","at":2}}""")
        assertEquals("deny", frame.record!!.answer)
    }

    @Test
    fun callsTheSessionRoutesWithCapsAndPaging() {
        val requests = mutableListOf<Request>()
        val bridge = DesktopBridgeClient(OkHttpClient.Builder().addInterceptor { chain ->
            val req = chain.request()
            requests.add(req)
            val body = when {
                req.url.encodedPath.endsWith("/sessions") -> """{"ok":true,"sessions":[{"id":"s1","title":"周报"}],"total":21,"nextOffset":20}"""
                req.url.encodedPath.endsWith("/messages") -> """{"ok":true,"messages":[],"start":0,"total":0}"""
                else -> """{"ok":true,"already":true,"record":{"answer":"过道","by":"desktop","at":3}}"""
            }
            Response.Builder().request(req).protocol(Protocol.HTTP_1_1).code(200).message("ok").body(body.toResponseBody()).build()
        }.build())
        val desktop = PairedDesktopInfo("d", "t", "PC", "127.0.0.1", listOf("127.0.0.1"), 19472, "0", 0.0)
        runBlocking {
            val page = bridge.listSessions(desktop, "bot/1", 20, "周")
            assertEquals(20, page.nextOffset)
            bridge.loadHistory(desktop, "bot/1", "s1", before = 40)
            bridge.setViewing(desktop, "bot/1", null)
            val pick = bridge.pickOption(desktop, "bot/1", "m1", "w1", "靠窗", 0)
            assertTrue(pick.already)
            assertEquals("过道", pick.record!!.answer)
        }
        assertEquals("/api/mobile/v1/bots/bot%2F1/sessions", requests[0].url.encodedPath)
        assertEquals("20", requests[0].url.queryParameter("offset"))
        assertEquals("周", requests[0].url.queryParameter("q"))
        assertEquals("40", requests[1].url.queryParameter("before"))
        assertEquals("/api/mobile/v1/bots/bot%2F1/viewing", requests[2].url.encodedPath)
        assertEquals("{}", Buffer().also { requests[2].body!!.writeTo(it) }.readUtf8())
        assertEquals("/api/mobile/v1/bots/bot%2F1/messages/m1/options/w1", requests[3].url.encodedPath)
        assertTrue(requests.all { it.header("X-BotArk-Caps")!!.split(",").contains("sessions-widgets") })
    }
}
