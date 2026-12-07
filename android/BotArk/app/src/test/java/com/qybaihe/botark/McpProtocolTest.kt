package com.qybaihe.botark

import com.qybaihe.botark.model.McpPhoneRules
import com.qybaihe.botark.model.McpSettings
import com.qybaihe.botark.model.MobileWsEnvelope
import com.qybaihe.botark.model.PairedDesktopInfo
import com.qybaihe.botark.model.WorkspaceSnapshot
import com.qybaihe.botark.service.DesktopBridgeClient
import com.qybaihe.botark.service.DesktopBridgeException
import kotlinx.coroutines.runBlocking
import kotlinx.serialization.json.Json
import kotlinx.serialization.json.JsonPrimitive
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
import org.junit.Assert.fail
import org.junit.Test

/** #96: phone rules, protocol compatibility (old desktops, `mcp` frames, `via`), and the MCP routes. */
class McpProtocolTest {
    private val json = Json { ignoreUnknownKeys = true }

    @Test
    fun phoneMayOnlyLower() {
        val off = McpSettings()
        assertFalse(McpPhoneRules.canToggleEnabled(off))
        assertFalse(McpPhoneRules.canPickSend(off.copy(enabled = true)))
        val send = McpSettings(enabled = true, access = "send", askEach = true)
        assertTrue(McpPhoneRules.canToggleEnabled(send))
        assertTrue(McpPhoneRules.canPickSend(send))
        assertFalse(McpPhoneRules.canToggleAskEach(send))
        assertTrue(McpPhoneRules.canToggleAskEach(send.copy(askEach = false)))
    }

    @Test
    fun oldDesktopHasNoCapAndNewFieldsDecode() {
        val old = json.decodeFromString<WorkspaceSnapshot>("""{"version":1,"bots":[],"caps":["sessions-widgets"]}""")
        assertFalse(old.supportsMcp)
        val env = json.decodeFromString<MobileWsEnvelope>(
            """{"type":"mcp","mcp":{"settings":{"enabled":true,"access":"send","askEach":true},"tokenTail":"k7Q2","future":1,
               "pending":[{"id":"p1","client":"Claude","kind":"send","botName":"Gemini","text":"hi","expiresAt":5}]}}"""
        )
        assertEquals("p1", env.mcp?.pending?.single()?.id)
        val snap = json.decodeFromString<WorkspaceSnapshot>(
            """{"caps":["sessions-widgets","mcp-control"],"messages":{"b1":[{"id":"m1","botId":"b1","role":"user","text":"x","via":{"client":"Claude","approvedBy":"phone","at":1}}]}}"""
        )
        assertTrue(snap.supportsMcp)
        assertEquals("你在手机上允许", snap.messages["b1"]?.single()?.via?.approvedLabel)
        val plain = json.decodeFromString<WorkspaceSnapshot>("""{"messages":{"b1":[{"id":"m1","botId":"b1","role":"user"}]}}""")
        assertNull(plain.messages["b1"]?.single()?.via)
    }

    @Test
    fun routesAndRefusals() {
        val requests = mutableListOf<Pair<Request, String>>()
        val bridge = DesktopBridgeClient(OkHttpClient.Builder().addInterceptor { chain ->
            val req = chain.request()
            val sent = req.body?.let { b -> Buffer().also { b.writeTo(it) }.readUtf8() }.orEmpty()
            requests.add(req to sent)
            val (code, body) = when {
                req.url.encodedPath.endsWith("/mcp/settings") -> 403 to """{"ok":false,"message":"升到「可发消息」要在电脑上做"}"""
                req.url.encodedPath.endsWith("/mcp/token") -> 200 to """{"ok":true,"token":"bkmcp_x"}"""
                else -> 200 to """{"ok":true,"already":true,"mcp":{"tokenTail":"k7Q2"}}"""
            }
            Response.Builder().request(req).protocol(Protocol.HTTP_1_1).code(code).message("x").body(body.toResponseBody()).build()
        }.build())
        val desktop = PairedDesktopInfo("d", "t", "PC", "127.0.0.1", listOf("127.0.0.1"), 19472, "0", 0.0)
        runBlocking {
            assertEquals("bkmcp_x", bridge.mcpToken(desktop))
            val res = bridge.mcpConfirm(desktop, "p 1", allow = true, quiet = true)
            assertTrue(res.already)
            try {
                bridge.mcpSettings(desktop, mapOf("access" to JsonPrimitive("send")))
                fail("403 should throw")
            } catch (e: DesktopBridgeException) {
                assertEquals("升到「可发消息」要在电脑上做", e.message)
            }
        }
        val confirm = requests[1]
        assertTrue(confirm.first.url.encodedPath.endsWith("/api/mobile/v1/mcp/confirm/p%201"))
        assertEquals("""{"allow":true,"quiet":true}""", confirm.second)
        assertTrue(requests.all { it.first.header("X-BotArk-Caps")!!.contains("mcp-control") })
    }
}
