package com.qybaihe.botark.mock

import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ColumnScope
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.runtime.remember
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import app.cash.paparazzi.DeviceConfig
import app.cash.paparazzi.Paparazzi
import com.qybaihe.botark.model.ConnectionStatus
import com.qybaihe.botark.model.MobileOutboundAttachment
import com.qybaihe.botark.model.PlatformId
import com.qybaihe.botark.model.WorkspaceSnapshot
import com.qybaihe.botark.model.SyncedBot
import com.qybaihe.botark.model.SyncedMessage
import com.qybaihe.botark.service.ChatDraft
import com.qybaihe.botark.service.ChatDraftStore
import com.qybaihe.botark.service.SavedExport
import com.qybaihe.botark.ui.components.PillToast
import com.qybaihe.botark.ui.screens.ChatComposer
import com.qybaihe.botark.ui.screens.ChatSearchBar
import com.qybaihe.botark.ui.screens.ChatTopBar
import com.qybaihe.botark.ui.screens.DraftRestoredHint
import com.qybaihe.botark.ui.screens.EditorialBotRow
import com.qybaihe.botark.ui.screens.ExportDoneCard
import com.qybaihe.botark.ui.screens.FloatingCollapse
import com.qybaihe.botark.ui.screens.LocalChatDrafts
import com.qybaihe.botark.ui.screens.MessageBubbleRow
import com.qybaihe.botark.ui.theme.ArkColors
import com.qybaihe.botark.ui.theme.ArkMonoFamily
import com.qybaihe.botark.ui.theme.BotArkTheme
import com.qybaihe.botark.viewmodel.BotArkUiState
import java.nio.file.Files
import org.junit.Rule
import org.junit.Test

/**
 * #93 after 「开工」: the approved ReadingMock screens drawn with the shipped components
 * (MessageTextBubble fold, FloatingCollapse, EditorialBotRow draft line, DraftRestoredHint,
 * ChatSearchBar + highlight, ExportDoneCard). ReadingMock stays as the approved mock.
 * The export sheet itself is a ModalBottomSheet window, which Paparazzi does not draw.
 */
class ReadingReal {
    @get:Rule
    val paparazzi = Paparazzi(deviceConfig = DeviceConfig.PIXEL_5, theme = "android:Theme.Material.Light.NoActionBar")

    private fun shot(name: String, dark: Boolean, body: @Composable () -> Unit) =
        paparazzi.snapshot("p93r-$name-${if (dark) "dark" else "light"}") { BotArkTheme(darkTheme = dark) { body() } }

    @Test fun foldLight() = shot("1-fold", false) { RealFold(open = false) }
    @Test fun foldDark() = shot("1-fold", true) { RealFold(open = false) }
    @Test fun unfoldLight() = shot("2-unfold", false) { RealFold(open = true) }
    @Test fun unfoldDark() = shot("2-unfold", true) { RealFold(open = true) }
    @Test fun draftListLight() = shot("3-draft-list", false) { RealDraftList() }
    @Test fun draftListDark() = shot("3-draft-list", true) { RealDraftList() }
    @Test fun draftChatLight() = shot("4-draft-chat", false) { RealDraftChat() }
    @Test fun draftChatDark() = shot("4-draft-chat", true) { RealDraftChat() }
    @Test fun searchLight() = shot("5-search", false) { RealSearch() }
    @Test fun searchDark() = shot("5-search", true) { RealSearch() }
    @Test fun exportedLight() = shot("7-exported", false) { RealExported() }
    @Test fun exportedDark() = shot("7-exported", true) { RealExported() }
}

private val bot = SyncedBot("b", PlatformId.GEMINI, "Gemini 研究员", activeAccountId = "acc")
private fun user(id: String, text: String) = SyncedMessage(id, "b", role = "user", text = text, delivery = "sent")
private fun reply(id: String, text: String) = SyncedMessage(id, "b", role = "bot", text = text)

private val LONG = buildList {
    add("上线前检查清单（共 4 节，24 项）")
    listOf("一、构建", "二、真机", "三、功能", "四、收尾").forEach { head ->
        add(""); add(head)
        (1..6).forEach { add("$it. $head 第 $it 项") }
        add("小结：本节 6 项全部打勾再进下一节。")
    }
}.joinToString("\n")

@Composable
private fun RealChat(caption: String, top: @Composable () -> Unit = {
    ChatTopBar(bot, ConnectionStatus.ONLINE, "在线 · 经电脑", true, {}, {}, {}, {})
}, above: @Composable () -> Unit = {}, draft: String = "", atts: List<MobileOutboundAttachment> = emptyList(), content: @Composable ColumnScope.() -> Unit) {
    val p = ArkColors.current
    Column(Modifier.fillMaxSize().background(p.canvas)) {
        Text(caption, fontSize = 11.sp, fontFamily = ArkMonoFamily, color = p.textTertiary, modifier = Modifier.padding(start = 18.dp, top = 18.dp, end = 18.dp, bottom = 2.dp))
        top()
        Column(
            verticalArrangement = Arrangement.spacedBy(12.dp),
            modifier = Modifier.weight(1f).fillMaxWidth().padding(horizontal = 14.dp, vertical = 8.dp),
            content = content
        )
        above()
        ChatComposer(
            bot = bot, draft = draft, onDraftChange = {}, canSend = true, canAttach = true, isTyping = false,
            reply = null, onCancelReply = {}, pendingAttachments = atts, onRemoveAttachment = {},
            attachError = null, attachMenuOpen = false, onAttachClick = {}, onPickMedia = {}, onPickFile = {},
            onStop = {}, onSend = {}
        )
    }
}

@Composable
private fun Bubble(m: SyncedMessage, expanded: Boolean? = null, q: String = "", strong: Int = -1, focused: Boolean = false) =
    MessageBubbleRow(m, onOpenImage = {}, onOpenVideo = {}, expanded = expanded, onToggleFold = {}, searchQuery = q, strongHit = strong, focused = focused)

@Composable
private fun RealFold(open: Boolean) {
    Box(Modifier.fillMaxSize()) {
        RealChat(if (open) "#93 真组件 · 展开后：末尾「收起」+ 浮动收起钮" else "#93 真组件 · 超过 20 行折叠，显示前 12 行") {
            if (!open) Bubble(user("u1", "给我一份完整的上线前检查清单"))
            Bubble(reply("a1", LONG), expanded = open)
            if (!open) Bubble(user("u2", "好，先看第一节"))
        }
        if (open) FloatingCollapse({}, Modifier.align(Alignment.TopCenter).padding(top = 114.dp))
    }
}

private val att = MobileOutboundAttachment("周报-第48周.xlsx", "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet", "data:application/octet-stream;base64,AAAA", 86_000)

@Composable
private fun RealDraftList() {
    val p = ArkColors.current
    val store = remember {
        ChatDraftStore(Files.createTempDirectory("p93r").toFile()).apply {
            put(ChatDraft("gem", "帮我把周报第二节改短一点，控制在 200 字", listOf(att), 0))
        }
    }
    val bots = listOf(
        SyncedBot("grok", PlatformId.GROK, "Grok 写手", activeAccountId = "a1"),
        SyncedBot("gem", PlatformId.GEMINI, "Gemini 研究员", activeAccountId = "a2"),
        SyncedBot("hark", PlatformId.HARK, "Hark 管家", activeAccountId = "a3")
    )
    val state = BotArkUiState(
        snapshot = WorkspaceSnapshot(
            bots = bots,
            messages = mapOf(
                "grok" to listOf(reply("g1", "已整理成三段，要不要再压缩？")),
                "gem" to listOf(reply("m1", "整理好了，网页和 PDF 都在附件里。")),
                "hark" to listOf(reply("h1", "明早 9:00 的会议提醒已设好。"))
            )
        )
    )
    CompositionLocalProvider(LocalChatDrafts provides store) {
        Column(Modifier.fillMaxSize().background(p.canvas)) {
            Text("#93 真组件 · 列表行：蓝色「草稿：」+ 内容 + 附件数", fontSize = 11.sp, fontFamily = ArkMonoFamily, color = p.textTertiary, modifier = Modifier.padding(18.dp))
            bots.forEach { EditorialBotRow(bot = it, state = state, onClick = {}) }
        }
    }
}

@Composable
private fun RealDraftChat() {
    RealChat(
        "#93 真组件 · 再进来：文字和附件回到输入框",
        above = { DraftRestoredHint(1_765_025_000_000) },
        draft = "帮我把周报第二节改短一点，控制在 200 字", atts = listOf(att)
    ) {
        Bubble(user("u1", "把周报整理成网页和 PDF"))
        Bubble(reply("a1", "整理好了，网页和 PDF 都在附件里。第二节偏长，需要的话我可以压缩。"))
    }
}

@Composable
private fun RealSearch() {
    val q = "周报"
    RealChat("#93 真组件 · 命中淡蓝，当前第 2 条实底 + 蓝框", top = { ChatSearchBar(q, {}, 1, 4, {}, {}, {}) }) {
        Bubble(user("u1", "把周报整理成网页和 PDF"), q = q)
        Bubble(reply("a1", "整理好了，网页和 PDF 都在附件里。"), q = q)
        Bubble(user("u2", "周报第二节太长了，压到 200 字以内"), q = q, strong = 0, focused = true)
        Bubble(reply("a2", "已压缩：第二节现在 186 字。要我把**周报**标题也统一成「第 48 周」吗？"), q = q)
        Bubble(user("u3", "好，下周报也照这个格式"), q = q)
    }
}

@Composable
private fun RealExported() {
    val saved = remember { SavedExport(android.net.Uri.EMPTY, "Gemini研究员-20261206.md", 18_600, "下载/BotArk") }
    RealChat("#93 真组件 · 导出完成：提示 + 文件卡", above = {
        Column(horizontalAlignment = Alignment.CenterHorizontally, verticalArrangement = Arrangement.spacedBy(10.dp), modifier = Modifier.fillMaxWidth()) {
            ExportDoneCard(saved, 312, {}, {}, Modifier.padding(horizontal = 14.dp))
            PillToast("已导出 312 条")
        }
    }) {
        Bubble(user("u1", "把周报整理成网页和 PDF"))
        Bubble(reply("a1", "整理好了，网页和 PDF 都在附件里。"))
    }
}
