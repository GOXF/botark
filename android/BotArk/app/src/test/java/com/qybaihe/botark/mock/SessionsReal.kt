package com.qybaihe.botark.mock

import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ColumnScope
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import app.cash.paparazzi.DeviceConfig
import app.cash.paparazzi.Paparazzi
import com.qybaihe.botark.model.ConnectionStatus
import com.qybaihe.botark.model.InteractionRecord
import com.qybaihe.botark.model.PendingApprovalItem
import com.qybaihe.botark.model.PlatformId
import com.qybaihe.botark.model.SessionSummary
import com.qybaihe.botark.model.SyncedApproval
import com.qybaihe.botark.model.SyncedBot
import com.qybaihe.botark.model.SyncedCard
import com.qybaihe.botark.model.SyncedMessage
import com.qybaihe.botark.model.SyncedOption
import com.qybaihe.botark.model.optionView
import com.qybaihe.botark.ui.screens.ChatApprovalsBlock
import com.qybaihe.botark.ui.screens.ChatComposer
import com.qybaihe.botark.ui.screens.ChatTopBar
import com.qybaihe.botark.ui.screens.MessageBubbleRow
import com.qybaihe.botark.ui.screens.OptionButtons
import com.qybaihe.botark.ui.screens.PastSessionBar
import com.qybaihe.botark.ui.screens.ProgressCardView
import com.qybaihe.botark.ui.screens.SessionSwitcherContent
import com.qybaihe.botark.ui.theme.ArkColors
import com.qybaihe.botark.ui.theme.ArkMonoFamily
import com.qybaihe.botark.ui.theme.BotArkTheme
import java.util.Calendar
import org.junit.Rule
import org.junit.Test

/**
 * #94 after 「开工」: the approved SessionsMock screens drawn with the shipped components
 * (ChatTopBar session entry, SessionSwitcherContent, OptionButtons, ChatApprovalsBlock, ProgressCardView, PastSessionBar).
 * The sheet itself is a ModalBottomSheet window, which Paparazzi does not draw, so its content is shown on a scrim.
 */
class SessionsReal {
    @get:Rule
    val paparazzi = Paparazzi(deviceConfig = DeviceConfig.PIXEL_5, theme = "android:Theme.Material.Light.NoActionBar")

    private fun shot(name: String, dark: Boolean, body: @Composable () -> Unit) =
        paparazzi.snapshot("p94r-$name-${if (dark) "dark" else "light"}") { BotArkTheme(darkTheme = dark) { body() } }

    @Test fun entryLight() = shot("1-entry", false) { RealEntry() }
    @Test fun entryDark() = shot("1-entry", true) { RealEntry() }
    @Test fun switcherLight() = shot("2-switcher", false) { RealSwitcher() }
    @Test fun switcherDark() = shot("2-switcher", true) { RealSwitcher() }
    @Test fun optionsLight() = shot("3-options", false) { RealOptions() }
    @Test fun optionsDark() = shot("3-options", true) { RealOptions() }
    @Test fun cardsLight() = shot("4-cards", false) { RealCards() }
    @Test fun cardsDark() = shot("4-cards", true) { RealCards() }
    @Test fun pastLight() = shot("5-past", false) { RealPast() }
    @Test fun pastDark() = shot("5-past", true) { RealPast() }
}

private val bot = SyncedBot("b", PlatformId.GEMINI, "Gemini 研究员", activeAccountId = "acc", activeSessionId = "s1")
private fun user(id: String, text: String) = SyncedMessage(id, "b", role = "user", text = text, delivery = "sent")
private fun reply(id: String, text: String, options: List<SyncedOption>? = null) = SyncedMessage(id, "b", role = "bot", text = text, options = options)
private val NOW = Calendar.getInstance().apply { set(2026, Calendar.DECEMBER, 6, 21, 0, 0) }.timeInMillis
private val AT = NOW.toDouble() - 8 * 60_000

@Composable
private fun RealChat(caption: String, title: String = "周报第 48 周", composer: Boolean = true, bottom: @Composable () -> Unit = {}, content: @Composable ColumnScope.() -> Unit) {
    val p = ArkColors.current
    Column(Modifier.fillMaxSize().background(p.canvas)) {
        Text(caption, fontSize = 11.sp, fontFamily = ArkMonoFamily, color = p.textTertiary, modifier = Modifier.padding(start = 18.dp, top = 18.dp, end = 18.dp, bottom = 2.dp))
        ChatTopBar(bot, ConnectionStatus.ONLINE, "在线 · 经电脑", true, {}, {}, {}, {}, sessionTitle = title, onOpenSessions = {})
        Column(
            verticalArrangement = Arrangement.spacedBy(12.dp),
            modifier = Modifier.weight(1f).fillMaxWidth().padding(horizontal = 14.dp, vertical = 8.dp),
            content = content
        )
        bottom()
        if (composer) {
            ChatComposer(
                bot = bot, draft = "", onDraftChange = {}, canSend = true, canAttach = true, isTyping = false,
                reply = null, onCancelReply = {}, pendingAttachments = emptyList(), onRemoveAttachment = {},
                attachError = null, attachMenuOpen = false, onAttachClick = {}, onPickMedia = {}, onPickFile = {},
                onStop = {}, onSend = {}
            )
        }
    }
}

@Composable
private fun Bubble(m: SyncedMessage) = MessageBubbleRow(m, onOpenImage = {}, onOpenVideo = {})

@Composable
private fun RealEntry() {
    RealChat("#94 真组件 · 顶栏：名字下是当前会话标题 ▾，时钟钮打开历史会话") {
        Bubble(user("u1", "把周报整理成网页和 PDF"))
        Bubble(reply("a1", "整理好了，网页和 PDF 都在附件里。第二节偏长，需要的话我可以压缩。"))
        Bubble(user("u2", "第二节压到 200 字"))
        Bubble(reply("a2", "已压缩到 196 字，其余不变。"))
    }
}

@Composable
private fun RealSwitcher() {
    val p = ArkColors.current
    val hour = 3_600_000.0
    val sessions = listOf(
        SessionSummary("s1", "周报第 48 周", NOW - 0.05 * hour, "已压缩到 196 字，其余不变。"),
        SessionSummary("s2", "安卓第三批的接口设计", NOW - 4.8 * hour, "会话列表建议按需拉取，每页 20 个…"),
        SessionSummary("s3", "北京周末去哪儿", NOW - 23.3 * hour, "推荐三条线路：颐和园、798、…"),
        SessionSummary("s4", "Paparazzi 截图字体问题", NOW - 35 * hour, "换成项目内置字体后中文正常了。", messageCount = 180),
        SessionSummary("s5", "年终总结提纲", NOW - 200 * hour, "一、今年做成的三件事 …")
    )
    Box(Modifier.fillMaxSize()) {
        RealEntry()
        Box(Modifier.fillMaxSize().background(androidx.compose.ui.graphics.Color.Black.copy(alpha = 0.32f)))
        Box(
            Modifier.align(Alignment.BottomCenter).fillMaxWidth()
                .clip(RoundedCornerShape(topStart = 24.dp, topEnd = 24.dp)).background(p.surface).padding(top = 14.dp)
        ) {
            SessionSwitcherContent(
                botName = bot.name, sessions = sessions, total = 37, currentId = "s1", query = "", loading = false, hasMore = true,
                canNew = true, onQuery = {}, onNew = {}, onOpen = {}, onLoadMore = {}, nowMs = NOW
            )
        }
    }
}

@Composable
private fun RealOptions() {
    val trains = SyncedOption("w1", listOf("G1 · 07:00 出发 · 4 小时 28 分", "G3 · 09:00 出发 · 4 小时 24 分", "G7 · 11:00 出发 · 4 小时 30 分"), selectedText = "G3 · 09:00 出发 · 4 小时 24 分")
    val seats = SyncedOption("w2", listOf("靠窗", "过道", "都行"))
    RealChat("#94 真组件 · 选项整行按钮：已选实心带勾，其余变灰；输入框仍可自己写") {
        Bubble(user("u1", "帮我订周六去上海的高铁"))
        Bubble(reply("a1", "周六上午有三个车次还有二等座，选哪个？"))
        OptionButtons(trains, optionView(trains, InteractionRecord(trains.selectedText!!, "phone", AT), null) { "20:52" }, { _, _ -> })
        Bubble(user("u2", "G3 · 09:00 出发 · 4 小时 24 分"))
        Bubble(reply("a2", "好的，靠窗还是过道？"))
        OptionButtons(seats, optionView(seats, null, "靠窗") { "20:53" }, { _, _ -> })
    }
}

@Composable
private fun RealCards() {
    val pending = PendingApprovalItem(
        "acc", bot.name, PlatformId.GEMINI,
        SyncedApproval("ap2", title = "允许 Gemini 开 PR？", detail = "仓库 GOXF/weekly · 用你的 GitHub 账号", decisionOptions = listOf("allow_once", "allow_always", "deny"))
    )
    RealChat("#94 真组件 · 确认卡答后收起成一行（写来源）；进度卡只看") {
        Bubble(user("u1", "把这份周报传到 GitHub，再开个 PR"))
        ChatApprovalsBlock(listOf(pending), listOf(InteractionRecord("allow_once", "phone", AT, "访问 github.com")), { _, _ -> })
        ProgressCardView(SyncedCard("c1", title = "正在浏览器里开 PR", subtitle = "github.com", status = "第 3 / 5 步"))
    }
}

@Composable
private fun RealPast() {
    RealChat("#94 真组件 · 在看历史会话：只能看，电脑不跟着切", title = "北京周末去哪儿", composer = false, bottom = { PastSessionBar("北京周末去哪儿") {} }) {
        Bubble(user("p1", "这周末北京有什么好去处？"))
        Bubble(reply("p2", "推荐三条线路：颐和园、798、南锣鼓巷。天气晴，适合户外。"))
        Bubble(user("p3", "第二条详细说说"))
    }
}
