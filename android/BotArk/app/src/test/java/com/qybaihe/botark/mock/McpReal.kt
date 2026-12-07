package com.qybaihe.botark.mock

import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.verticalScroll
import androidx.compose.runtime.Composable
import androidx.compose.ui.Modifier
import androidx.compose.ui.unit.dp
import app.cash.paparazzi.DeviceConfig
import app.cash.paparazzi.Paparazzi
import com.qybaihe.botark.model.McpAddress
import com.qybaihe.botark.model.McpClient
import com.qybaihe.botark.model.McpFailure
import com.qybaihe.botark.model.McpLogEntry
import com.qybaihe.botark.model.McpPending
import com.qybaihe.botark.model.McpSettings
import com.qybaihe.botark.model.McpStale
import com.qybaihe.botark.model.McpState
import com.qybaihe.botark.model.McpVia
import com.qybaihe.botark.model.SyncedMessage
import com.qybaihe.botark.ui.screens.McpActions
import com.qybaihe.botark.ui.screens.McpConfirmOverlay
import com.qybaihe.botark.ui.screens.McpControlScreen
import com.qybaihe.botark.ui.screens.McpEntry
import com.qybaihe.botark.ui.screens.MessageBubbleRow
import com.qybaihe.botark.ui.theme.ArkColors
import com.qybaihe.botark.ui.theme.BotArkTheme
import com.qybaihe.botark.viewmodel.McpUi
import org.junit.Rule
import org.junit.Test
import java.util.Calendar

/**
 * #96 after 「开工」: the approved McpMock screens drawn with the shipped components
 * (McpEntry, McpControlScreen, McpConfirmOverlay, MessageBubbleRow + McpViaLine). Fake data only.
 */
class McpReal {
    @get:Rule
    val paparazzi = Paparazzi(deviceConfig = DeviceConfig.PIXEL_5, theme = "android:Theme.Material.Light.NoActionBar")

    private fun shot(name: String, dark: Boolean, body: @Composable () -> Unit) =
        paparazzi.snapshot("p96r-$name-${if (dark) "dark" else "light"}") { BotArkTheme(darkTheme = dark) { body() } }

    @Test fun entryLight() = shot("1-entry", false) { RealEntry() }
    @Test fun entryDark() = shot("1-entry", true) { RealEntry() }
    @Test fun connectLight() = shot("2-connect", false) { RealScreen(live("read")) }
    @Test fun connectDark() = shot("2-connect", true) { RealScreen(live("read")) }
    @Test fun accessLight() = shot("3-access", false) { RealScreen(live("send"), scrolled = true) }
    @Test fun accessDark() = shot("3-access", true) { RealScreen(live("send"), scrolled = true) }
    @Test fun confirmLight() = shot("4-confirm", false) { RealConfirm() }
    @Test fun confirmDark() = shot("4-confirm", true) { RealConfirm() }
    @Test fun chatLight() = shot("5-chat", false) { RealChat() }
    @Test fun chatDark() = shot("5-chat", true) { RealChat() }
    @Test fun offlineLight() = shot("6-offline", false) { McpControlScreen(McpUi(live("read")), connected = false, supportsMcp = true, desktopName = "GOXF-PC", actions = McpActions()) }
    @Test fun offlineDark() = shot("6-offline", true) { McpControlScreen(McpUi(live("read")), connected = false, supportsMcp = true, desktopName = "GOXF-PC", actions = McpActions()) }
    @Test fun errorsLight() = shot("7-errors", false) { RealScreen(troubled()) }
    @Test fun errorsDark() = shot("7-errors", true) { RealScreen(troubled()) }
    @Test fun unsupportedLight() = shot("7b-unsupported", false) { McpControlScreen(McpUi(), connected = true, supportsMcp = false, desktopName = "GOXF-PC", actions = McpActions()) }
    @Test fun unsupportedDark() = shot("7b-unsupported", true) { McpControlScreen(McpUi(), connected = true, supportsMcp = false, desktopName = "GOXF-PC", actions = McpActions()) }
}

private fun at(h: Int, m: Int): Double = Calendar.getInstance().apply { set(2026, 11, 7, h, m, 0) }.timeInMillis.toDouble()

private fun live(access: String) = McpState(
    settings = McpSettings(enabled = true, access = access, askEach = true),
    tokenTail = "k7Q2",
    addresses = listOf(McpAddress("wifi", "http://192.168.1.8:19472/mcp"), McpAddress("relay", "https://botark-m.haisiku.com/mcp")),
    clients = listOf(McpClient("c1", "Claude", at(12, 21)), McpClient("c2", "Hark", at(9, 12))),
    log = listOf(
        McpLogEntry(at(12, 21), "Claude", "发消息给 Gemini 研究员", "手机上允许", "ok"),
        McpLogEntry(at(12, 20), "Claude", "读了「Gemini 研究员」最近 20 条"),
        McpLogEntry(at(12, 18), "Claude", "列出了 Bot（6 个）"),
        McpLogEntry(at(12, 5), "Hark", "撤回一条给 Gemini 研究员", "已拒绝", "err")
    )
)

private fun troubled() = live("send").copy(
    relayOk = false,
    staleToken = McpStale(3, at(12, 5)),
    lastFailure = McpFailure("Claude", "Gemini 研究员", "Gemini 研究员未登录，登录要在电脑上做", System.currentTimeMillis().toDouble())
)

@Composable
private fun RealScreen(state: McpState, scrolled: Boolean = false) {
    // The access part sits below the fold: the 3-access shot starts scrolled to the bottom.
    McpControlScreen(McpUi(state), connected = true, supportsMcp = true, desktopName = "GOXF-PC", actions = McpActions(), initialScroll = if (scrolled) 100_000 else 0)
}

@Composable
private fun RealEntry() {
    Column(Modifier.fillMaxSize().background(ArkColors.current.canvas).padding(18.dp), verticalArrangement = Arrangement.spacedBy(16.dp)) {
        McpEntry(McpUi(live("read")), supportsMcp = true) {}
        McpEntry(McpUi(live("read").copy(settings = McpSettings())), supportsMcp = true) {}
        McpEntry(McpUi(), supportsMcp = false) {}
    }
}

private val pending = McpPending(
    id = "p1", client = "Claude", kind = "send", botId = "b1", botName = "Gemini 研究员",
    text = "第二节再压到 150 字，保留数据表。", createdAt = 0.0, expiresAt = 112_000.0
)

@Composable
private fun RealConfirm() {
    Box(Modifier.fillMaxSize().background(ArkColors.current.canvas)) {
        Column(Modifier.padding(16.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) { ChatRows(withVia = false) }
        McpConfirmOverlay(pending, now = { 0L }) { _, _, _ -> }
    }
}

@Composable
private fun RealChat() {
    Column(Modifier.fillMaxSize().background(ArkColors.current.canvas).verticalScroll(rememberScrollState()).padding(16.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
        ChatRows(withVia = true)
    }
}

@Composable
private fun ChatRows(withVia: Boolean) {
    val msgs = listOf(
        SyncedMessage("m1", "b1", role = "bot", text = "整理好了，网页和 PDF 都在附件里。第二节偏长，需要的话我可以压缩。"),
        SyncedMessage("m2", "b1", role = "user", text = "第二节再压到 150 字，保留数据表。", delivery = "sent",
            via = if (withVia) McpVia("Claude", "phone", at(12, 21)) else null),
        SyncedMessage("m3", "b1", role = "bot", text = "已压到 148 字，数据表保留不动。")
    )
    msgs.forEach { MessageBubbleRow(it, onOpenImage = {}, onOpenVideo = {}) }
}
