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
import com.qybaihe.botark.ui.screens.EditorialBotRow
import com.qybaihe.botark.ui.theme.ArkColors
import com.qybaihe.botark.ui.theme.ArkMonoFamily
import com.qybaihe.botark.ui.theme.ArkSansFamily
import com.qybaihe.botark.ui.theme.BotArkTheme
import com.qybaihe.botark.viewmodel.BotArkUiState
import org.junit.Rule
import org.junit.Test

/**
 * Mock registry for P1 (#79): screenshots of the proposed UI with fake data, light + dark.
 * Bot list uses the real EditorialBotRow; file cards and delivery lines are the proposal (moved into ui/ after「开工」).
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
    Column(
        verticalArrangement = Arrangement.spacedBy(10.dp),
        modifier = Modifier.fillMaxSize().background(palette.canvas).padding(horizontal = 14.dp, vertical = 20.dp)
    ) {
        MockCaption("P1 · 文件卡 + 送达状态（方案）")
        UserSide { Bubble("把周报整理成网页和 PDF", user = true); Delivery(DeliveryState.SENT) }
        BotSide {
            Bubble("整理好了，源码在 github.com/GOXF/botark ，附件如下：", user = false, link = "github.com/GOXF/botark")
            FileCard(Icons.Rounded.Language, palette.prismBlue, "周报-1206.html", "网页 · 86 KB · 浏览器打开", FileAction.OPEN)
            FileCard(Icons.Rounded.PictureAsPdf, palette.rose, "周报-1206.pdf", "PDF · 1.2 MB · 系统打开", FileAction.OPEN)
            FileCard(Icons.Rounded.FolderZip, palette.amber, "素材.zip", "压缩包 · 3.4 MB · 系统打开", FileAction.OPEN)
            FileCard(Icons.Rounded.TableChart, palette.emerald, "数据.xlsx", "表格 · 24 MB · 太大，只在电脑上", FileAction.DESKTOP_ONLY)
            FileCard(Icons.Rounded.Terminal, palette.textTertiary, "setup.exe", "程序 · 手机上不打开", FileAction.BLOCKED)
        }
        UserSide { Bubble("再加一页图表", user = true); Delivery(DeliveryState.SENDING) }
        UserSide { Bubble("@DS 写手 润色一下", user = true); Delivery(DeliveryState.NO_REPLY) }
        UserSide { Bubble("用 Gemini 查下数据来源", user = true); Delivery(DeliveryState.FAILED) }
    }
}

@Composable private fun UserSide(content: @Composable () -> Unit) =
    Column(horizontalAlignment = Alignment.End, verticalArrangement = Arrangement.spacedBy(4.dp), modifier = Modifier.fillMaxWidth()) { content() }

@Composable private fun BotSide(content: @Composable () -> Unit) =
    Column(horizontalAlignment = Alignment.Start, verticalArrangement = Arrangement.spacedBy(6.dp), modifier = Modifier.fillMaxWidth()) { content() }

@Composable
private fun MockCaption(text: String) =
    Text(text, fontSize = 11.sp, fontFamily = ArkMonoFamily, color = ArkColors.current.textTertiary, modifier = Modifier.padding(start = 18.dp, bottom = 8.dp))

@Composable
private fun Bubble(text: String, user: Boolean, link: String? = null) {
    val palette = ArkColors.current
    val shape = RoundedCornerShape(18.dp, 18.dp, if (user) 18.dp else 6.dp, if (user) 6.dp else 18.dp)
    val styled = buildAnnotatedString {
        if (link == null) append(text) else {
            val i = text.indexOf(link)
            append(text.substring(0, i))
            withStyle(SpanStyle(color = palette.accent, textDecoration = TextDecoration.Underline)) { append(link) }
            append(text.substring(i + link.length))
        }
    }
    Text(
        styled, fontSize = 13.8.sp, fontFamily = ArkSansFamily, lineHeight = 20.5.sp,
        color = if (user) palette.onInk else palette.textPrimary,
        modifier = Modifier.widthIn(max = 314.dp).clip(shape)
            .background(if (user) palette.ink else palette.surface)
            .then(if (user) Modifier else Modifier.border(0.8.dp, palette.hairline, shape))
            .padding(horizontal = 13.dp, vertical = 10.dp)
    )
}

private enum class FileAction { OPEN, DESKTOP_ONLY, BLOCKED }

@Composable
private fun FileCard(icon: ImageVector, tint: Color, name: String, meta: String, action: FileAction) {
    val palette = ArkColors.current
    val shape = RoundedCornerShape(14.dp)
    val dim = action == FileAction.BLOCKED
    Row(
        verticalAlignment = Alignment.CenterVertically,
        horizontalArrangement = Arrangement.spacedBy(10.dp),
        modifier = Modifier.widthIn(max = 268.dp).fillMaxWidth().clip(shape)
            .background(palette.surface).border(0.8.dp, palette.hairline, shape)
            .padding(horizontal = 11.dp, vertical = 9.dp)
    ) {
        Box(
            contentAlignment = Alignment.Center,
            modifier = Modifier.size(32.dp).clip(RoundedCornerShape(9.dp)).background(tint.copy(alpha = if (dim) 0.08f else 0.13f))
        ) { Icon(icon, null, tint = if (dim) palette.textTertiary else tint, modifier = Modifier.size(17.dp)) }
        Column(Modifier.weight(1f)) {
            Text(name, fontSize = 13.sp, fontFamily = ArkSansFamily, fontWeight = FontWeight.SemiBold,
                color = if (dim) palette.textSecondary else palette.textPrimary, maxLines = 1, overflow = TextOverflow.Ellipsis)
            Text(meta, fontSize = 11.sp, fontFamily = ArkSansFamily, color = palette.textTertiary, maxLines = 1)
        }
        val (a, t) = when (action) {
            FileAction.OPEN -> Icons.AutoMirrored.Rounded.OpenInNew to palette.textSecondary
            FileAction.DESKTOP_ONLY -> Icons.Rounded.Computer to palette.textTertiary
            FileAction.BLOCKED -> Icons.Rounded.Block to palette.textTertiary
        }
        Icon(a, null, tint = t, modifier = Modifier.size(16.dp))
    }
}

private enum class DeliveryState { SENDING, SENT, FAILED, NO_REPLY }

@Composable
private fun Delivery(state: DeliveryState) {
    val palette = ArkColors.current
    Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(4.dp), modifier = Modifier.padding(end = 4.dp)) {
        val (label, color) = when (state) {
            DeliveryState.SENDING -> "发送中" to palette.textTertiary
            DeliveryState.SENT -> "已送达" to palette.textTertiary
            DeliveryState.FAILED -> "发送失败 · 点这里重发" to palette.rose
            DeliveryState.NO_REPLY -> "对方没回复 · 点这里重发" to palette.amber
        }
        when (state) {
            DeliveryState.SENDING -> CircularProgressIndicator(strokeWidth = 1.4.dp, color = color, modifier = Modifier.size(9.dp))
            DeliveryState.SENT -> Icon(Icons.Rounded.Done, null, tint = color, modifier = Modifier.size(11.dp))
            DeliveryState.FAILED -> Icon(Icons.Rounded.ErrorOutline, null, tint = color, modifier = Modifier.size(11.dp))
            DeliveryState.NO_REPLY -> Icon(Icons.Rounded.Schedule, null, tint = color, modifier = Modifier.size(11.dp))
        }
        Text(label, fontSize = 10.sp, fontFamily = ArkMonoFamily, color = color)
    }
}

