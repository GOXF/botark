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
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import app.cash.paparazzi.DeviceConfig
import app.cash.paparazzi.Paparazzi
import com.qybaihe.botark.model.MessageAction
import com.qybaihe.botark.model.MobileOutboundAttachment
import com.qybaihe.botark.model.PlatformId
import com.qybaihe.botark.model.ReplyDraft
import com.qybaihe.botark.model.SyncedBot
import com.qybaihe.botark.model.SyncedMessage
import com.qybaihe.botark.model.menuActions
import com.qybaihe.botark.ui.components.MessageActionMenu
import com.qybaihe.botark.ui.components.PillToast
import com.qybaihe.botark.ui.components.RecalledNotice
import com.qybaihe.botark.ui.screens.ChatComposer
import com.qybaihe.botark.ui.screens.MessageBubbleRow
import com.qybaihe.botark.ui.theme.ArkColors
import com.qybaihe.botark.ui.theme.ArkMonoFamily
import com.qybaihe.botark.ui.theme.BotArkTheme
import org.junit.Rule
import org.junit.Test

/**
 * #92 after 「开工」: the same 6 screens as MsgActionsMock, drawn with the shipped components
 * (MessageBubbleRow + MarkdownBody, ChatComposer, MessageActionMenu, ReplyQuoteBar, RecalledNotice,
 * AttachPickerMenu, DraftFileCard, PillToast). MsgActionsMock stays as the approved mock.
 */
class MsgActionsReal {
    @get:Rule
    val paparazzi = Paparazzi(deviceConfig = DeviceConfig.PIXEL_5, theme = "android:Theme.Material.Light.NoActionBar")

    private fun shot(name: String, dark: Boolean, body: @Composable () -> Unit) =
        paparazzi.snapshot("p92r-$name-${if (dark) "dark" else "light"}") { BotArkTheme(darkTheme = dark) { body() } }

    @Test fun menuLight() = shot("1-menu", false) { RealMenu() }
    @Test fun menuDark() = shot("1-menu", true) { RealMenu() }
    @Test fun quoteLight() = shot("2-quote", false) { RealQuote() }
    @Test fun quoteDark() = shot("2-quote", true) { RealQuote() }
    @Test fun markdownLight() = shot("3-markdown", false) { RealMarkdown() }
    @Test fun markdownDark() = shot("3-markdown", true) { RealMarkdown() }
    @Test fun recallLight() = shot("4-recall", false) { RealRecall() }
    @Test fun recallDark() = shot("4-recall", true) { RealRecall() }
    @Test fun attachLight() = shot("5-attach", false) { RealAttach() }
    @Test fun attachDark() = shot("5-attach", true) { RealAttach() }
    @Test fun copiedLight() = shot("6-copied", false) { RealCopied() }
    @Test fun copiedDark() = shot("6-copied", true) { RealCopied() }
}

private val bot = SyncedBot("b", PlatformId.GEMINI, "Gemini 研究员", activeAccountId = "acc")
private const val BOT_REPLY = "数据来源有三处：国家统计局 2025 年报、行业协会季度简报，以及公司内部销售看板。前两处可以公开引用。"
private fun user(id: String, text: String, extra: (SyncedMessage) -> SyncedMessage = { it }) =
    extra(SyncedMessage(id, "b", role = "user", text = text, delivery = "sent"))
private fun reply(id: String, text: String) = SyncedMessage(id, "b", role = "bot", text = text)

private const val MARKDOWN = """### 部署检查清单
上线前按顺序过一遍：
1. 备份数据库，记下回滚命令
2. 合并 PR，等 CI **全绿**
3. 灰度 10% 用户，观察 30 分钟

#### 注意
- 令牌只放安全表单，不进聊天
- 生产环境改动先征得同意，见 [规范](https://github.com/GOXF/botark)

```bash
git -c core.hooksPath=NUL \
  push origin goxf/feat-x
gh pr create --draft
```

| 环境 | 分支 | 状态 | 负责人 | 上次部署 |
|---|---|---|---|---|
| 开发 | goxf/portable | 通过 | GOXF | 12-06 16:40 |
| 预发 | main | 待审 | GOXF | 12-05 21:10 |
| 生产 | v1.8.2 | 运行中 | GOXF | 12-01 10:00 |

> 先备份，再动手；留好回滚办法。"""

@Composable
private fun RealScreen(
    caption: String,
    draft: String = "",
    replyDraft: ReplyDraft? = null,
    attachments: List<MobileOutboundAttachment> = emptyList(),
    attachMenuOpen: Boolean = false,
    content: @Composable ColumnScope.() -> Unit
) {
    val p = ArkColors.current
    Column(Modifier.fillMaxSize().background(p.canvas)) {
        Text(caption, fontSize = 11.sp, fontFamily = ArkMonoFamily, color = p.textTertiary, modifier = Modifier.padding(start = 18.dp, top = 22.dp, end = 18.dp, bottom = 6.dp))
        Column(
            verticalArrangement = Arrangement.spacedBy(12.dp),
            modifier = Modifier.weight(1f).fillMaxWidth().padding(horizontal = 14.dp, vertical = 8.dp),
            content = content
        )
        ChatComposer(
            bot = bot, draft = draft, onDraftChange = {}, canSend = true, canAttach = true, isTyping = false,
            reply = replyDraft, onCancelReply = {}, pendingAttachments = attachments, onRemoveAttachment = {},
            attachError = null, attachMenuOpen = attachMenuOpen, onAttachClick = {}, onPickMedia = {}, onPickFile = {},
            onStop = {}, onSend = {}
        )
    }
}

@Composable
private fun Bubble(m: SyncedMessage, all: List<SyncedMessage> = emptyList()) {
    val who = all.firstOrNull { it.id == m.replyToId }?.let { if (it.isUser) "你" else bot.name } ?: bot.name
    MessageBubbleRow(m, onOpenImage = {}, onOpenVideo = {}, onLongPress = {}, quoteWho = who)
}

@Composable
private fun RealMenu() {
    val own = user("u1", "帮我把周报第二节改短一点")
    val botMsg = reply("a1", BOT_REPLY)
    Box(Modifier.fillMaxSize()) {
        RealScreen("#92 真组件 · 长按气泡：自己的消息 4 项，Bot 的消息没有撤回") {}
        Column(
            verticalArrangement = Arrangement.spacedBy(10.dp),
            modifier = Modifier.fillMaxSize().background(androidx.compose.ui.graphics.Color.Black.copy(alpha = 0.40f)).padding(horizontal = 14.dp, vertical = 64.dp)
        ) {
            Bubble(botMsg)
            MessageActionMenu(menuActions(botMsg, canResend = true, canRecall = true), onPick = {})
            Box(Modifier.padding(top = 18.dp))
            Bubble(own)
            Box(Modifier.fillMaxWidth(), contentAlignment = Alignment.CenterEnd) {
                MessageActionMenu(menuActions(own, canResend = true, canRecall = true), onPick = {})
            }
        }
    }
}

@Composable
private fun RealQuote() {
    val msgs = listOf(
        user("u1", "用 Gemini 查下数据来源"),
        reply("a1", BOT_REPLY),
        user("u2", "前两处的链接发我一下") { it.copy(replyToId = "a1", replyQuote = BOT_REPLY) },
        reply("a2", "统计局年报和协会简报的链接如下。").copy(replyToId = "u2", replyQuote = "前两处的链接发我一下")
    )
    RealScreen("#92 真组件 · 引用：输入框上方引用条，发出后气泡带引用块", draft = "第三处能公开吗？", replyDraft = ReplyDraft("a1", bot.name, BOT_REPLY)) {
        msgs.forEach { Bubble(it, msgs) }
    }
}

@Composable
private fun RealMarkdown() {
    RealScreen("#92 真组件 · Markdown：标题、列表、代码块、表格、引用块") {
        Bubble(user("u1", "给我一份上线前的检查清单"))
        Bubble(reply("a1", MARKDOWN))
    }
}

@Composable
private fun RealRecall() {
    RealScreen("#92 真组件 · 撤回后：占位一行，原文回到输入框", draft = "帮我把周报第二节改短一点，控制在 200 字") {
        Bubble(user("u1", "把周报整理成网页和 PDF"))
        Bubble(reply("a1", "整理好了，网页和 PDF 都在附件里。"))
        RecalledNotice()
    }
}

@Composable
private fun RealAttach() {
    val pdf = MobileOutboundAttachment("合同-终版-2026.pdf", "application/pdf", "data:application/pdf;base64,AAAA", size = 2_516_582)
    RealScreen("#92 真组件 · 附件：+ 打开选择；选好的 pdf 先放进草稿卡", draft = "看下第 3 页的违约条款", attachments = listOf(pdf), attachMenuOpen = true) {
        Bubble(reply("a1", "合同发我看看"))
    }
}

@Composable
private fun RealCopied() {
    Box(Modifier.fillMaxSize()) {
        RealScreen("#92 真组件 · 复制成功：底部全圆胶囊提示，2 秒后消失") {
            Bubble(user("u1", "用 Gemini 查下数据来源"))
            Bubble(reply("a1", BOT_REPLY))
        }
        Box(Modifier.align(Alignment.BottomCenter).padding(bottom = 96.dp)) { PillToast("已复制") }
    }
}
