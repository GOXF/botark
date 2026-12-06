package com.qybaihe.botark.mock

import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.widthIn
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.rounded.OpenInNew
import androidx.compose.material.icons.rounded.Block
import androidx.compose.material.icons.rounded.Computer
import androidx.compose.material.icons.rounded.Done
import androidx.compose.material.icons.rounded.ErrorOutline
import androidx.compose.material.icons.rounded.FolderZip
import androidx.compose.material.icons.rounded.Language
import androidx.compose.material.icons.rounded.PictureAsPdf
import androidx.compose.material.icons.rounded.Schedule
import androidx.compose.material.icons.rounded.TableChart
import androidx.compose.material.icons.rounded.Terminal
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.Icon
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.text.SpanStyle
import androidx.compose.ui.text.buildAnnotatedString
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextDecoration
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.text.withStyle
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import app.cash.paparazzi.DeviceConfig
import app.cash.paparazzi.Paparazzi
import com.qybaihe.botark.model.ConnectionStatus
import com.qybaihe.botark.model.PlatformId
import com.qybaihe.botark.model.SyncedAccount
import com.qybaihe.botark.model.SyncedBot
import com.qybaihe.botark.model.SyncedMessage
import com.qybaihe.botark.model.WorkspaceSnapshot
import com.qybaihe.botark.model.SyncedMediaPart
import com.qybaihe.botark.ui.screens.EditorialBotRow
import com.qybaihe.botark.ui.screens.MessageBubbleRow
import com.qybaihe.botark.ui.theme.ArkColors
import com.qybaihe.botark.ui.theme.ArkMonoFamily
import com.qybaihe.botark.ui.theme.ArkSansFamily
import com.qybaihe.botark.ui.theme.BotArkTheme
import com.qybaihe.botark.viewmodel.BotArkUiState
import org.junit.Rule
import org.junit.Test

/**
 * Mock registry for P1 (#79): screenshots of the proposed UI with fake data, light + dark.
 * Both screens use real components (EditorialBotRow, MessageBubbleRow with FileCard / DeliveryLine).
 * Rejected variants stay here.
 */
class P1ParityMock {
    @get:Rule
    val paparazzi = Paparazzi(deviceConfig = DeviceConfig.PIXEL_5, theme = "android:Theme.Material.Light.NoActionBar")

    @Test fun botsLight() = paparazzi.snapshot("p1-bots-light") { BotArkTheme(darkTheme = false) { BotsMock() } }
    @Test fun botsDark() = paparazzi.snapshot("p1-bots-dark") { BotArkTheme(darkTheme = true) { BotsMock() } }
    @Test fun chatLight() = paparazzi.snapshot("p1-chat-light") { BotArkTheme(darkTheme = false) { ChatMock() } }
    @Test fun chatDark() = paparazzi.snapshot("p1-chat-dark") { BotArkTheme(darkTheme = true) { ChatMock() } }
}

private val mockBots = listOf(
    Triple("b1", PlatformId.GEMINI, "Gemini 研究员"),
    Triple("b2", PlatformId.DS_BOT, "DS 写手"),
    Triple("b3", PlatformId.EXTERNAL, "本地 Claude CLI"),
    Triple("b4", PlatformId.UNKNOWN, "新平台 Bot"),
    Triple("b5", PlatformId.META_MUSE, "Muse 总控")
)

@Composable
private fun BotsMock() {
    val palette = ArkColors.current
    val bots = mockBots.map { (id, p, name) -> SyncedBot(id, p, name, activeAccountId = "acc_$id", lastActivityAt = 0.0) }
    val snapshot = WorkspaceSnapshot(
        bots = bots,
        accounts = bots.associate { it.activeAccountId to SyncedAccount(it.activeAccountId, it.platformId, it.name, status = ConnectionStatus.ONLINE) },
        messages = bots.associate { it.id to listOf(SyncedMessage("m_${it.id}", it.id, role = "bot", text = "${it.platformId.standaloneSubtitle} · 最近一条回复")) }
    )
    val state = BotArkUiState(snapshot = snapshot)
    Column(Modifier.fillMaxSize().background(palette.canvas).padding(top = 24.dp)) {
        MockCaption("P1 · 新平台在 Bot 列表里（真组件 EditorialBotRow）")
        bots.forEach { EditorialBotRow(bot = it, state = state, onClick = {}) }
    }
}

@Composable
private fun ChatMock() {
    val palette = ArkColors.current
    val data = "data:application/octet-stream;base64," + "A".repeat(4000)
    fun file(name: String, mime: String, path: String = data) = SyncedMediaPart("file", path, name, mime)
    val msgs = listOf(
        SyncedMessage("u1", "b", role = "user", text = "把周报整理成网页和 PDF", delivery = "sent"),
        SyncedMessage(
            "a1", "b", role = "bot", text = "整理好了，源码在 https://github.com/GOXF/botark ，附件如下：",
            media = listOf(
                file("周报-1206.html", "text/html"),
                file("周报-1206.pdf", "application/pdf"),
                file("素材.zip", "application/zip"),
                file("数据.xlsx", "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet", "数据.xlsx"),
                file("setup.exe", "application/x-msdownload")
            )
        ),
        SyncedMessage("u2", "b", role = "user", text = "再加一页图表", delivery = "sending"),
        SyncedMessage("u3", "b", role = "user", text = "@DS 写手 润色一下", delivery = "no-reply"),
        SyncedMessage("u4", "b", role = "user", text = "用 Gemini 查下数据来源", delivery = "failed")
    )
    Column(
        verticalArrangement = Arrangement.spacedBy(10.dp),
        modifier = Modifier.fillMaxSize().background(palette.canvas).padding(horizontal = 14.dp, vertical = 20.dp)
    ) {
        MockCaption("P1 · 文件卡 + 送达状态（真组件 MessageBubbleRow）")
        msgs.forEach { m ->
            MessageBubbleRow(m, onOpenImage = {}, onOpenVideo = {}, onRetry = if (m.delivery == "failed" || m.delivery == "no-reply") ({}) else null)
        }
    }
}

@Composable
private fun MockCaption(text: String) =
    Text(text, fontSize = 11.sp, fontFamily = ArkMonoFamily, color = ArkColors.current.textTertiary, modifier = Modifier.padding(start = 18.dp, bottom = 8.dp))
