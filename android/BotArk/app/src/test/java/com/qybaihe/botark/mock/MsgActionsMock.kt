package com.qybaihe.botark.mock

import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.rounded.Undo
import androidx.compose.material.icons.rounded.CheckCircle
import androidx.compose.material.icons.rounded.Close
import androidx.compose.material.icons.rounded.ContentCopy
import androidx.compose.material.icons.rounded.FormatQuote
import androidx.compose.material.icons.rounded.InsertDriveFile
import androidx.compose.material.icons.rounded.PermMedia
import androidx.compose.material.icons.rounded.PictureAsPdf
import androidx.compose.material.icons.rounded.Replay
import androidx.compose.material3.Icon
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import app.cash.paparazzi.DeviceConfig
import app.cash.paparazzi.Paparazzi
import com.qybaihe.botark.ui.theme.ArkColors
import com.qybaihe.botark.ui.theme.ArkSansFamily
import com.qybaihe.botark.ui.theme.BotArkTheme
import org.junit.Rule
import org.junit.Test

/**
 * Mock registry for #92 (copy / quote / resend / recall / markdown / attach), fake data, light + dark.
 * Test source set only: nothing here ships. Components are temporary Mock Composables (MsgActionsKit.kt).
 */
class MsgActionsMock {
    @get:Rule
    val paparazzi = Paparazzi(deviceConfig = DeviceConfig.PIXEL_5, theme = "android:Theme.Material.Light.NoActionBar")

    private fun shot(name: String, dark: Boolean, body: @Composable () -> Unit) =
        paparazzi.snapshot("p92-$name-${if (dark) "dark" else "light"}") { BotArkTheme(darkTheme = dark) { body() } }

    @Test fun menuLight() = shot("1-menu", false) { MenuMock() }
    @Test fun menuDark() = shot("1-menu", true) { MenuMock() }
    @Test fun quoteLight() = shot("2-quote", false) { QuoteMock() }
    @Test fun quoteDark() = shot("2-quote", true) { QuoteMock() }
    @Test fun markdownLight() = shot("3-markdown", false) { MarkdownMock() }
    @Test fun markdownDark() = shot("3-markdown", true) { MarkdownMock() }
    @Test fun recallLight() = shot("4-recall", false) { RecallMock() }
    @Test fun recallDark() = shot("4-recall", true) { RecallMock() }
    @Test fun attachLight() = shot("5-attach", false) { AttachMock() }
    @Test fun attachDark() = shot("5-attach", true) { AttachMock() }
    @Test fun copiedLight() = shot("6-copied", false) { CopiedMock() }
    @Test fun copiedDark() = shot("6-copied", true) { CopiedMock() }
}

private const val BOT_REPLY = "数据来源有三处：国家统计局 2025 年报、行业协会季度简报，以及公司内部销售看板。前两处可以公开引用。"
private const val USER_ASK = "帮我把周报第二节改短一点"

private val ownMenu = listOf(
    Triple(Icons.Rounded.ContentCopy, "复制", false),
    Triple(Icons.Rounded.FormatQuote, "引用", false),
    Triple(Icons.Rounded.Replay, "再发一次", false),
    Triple(Icons.AutoMirrored.Rounded.Undo, "撤回", true)
)
private val botMenu = ownMenu.take(3)

@Composable
private fun MenuMock() {
    val p = ArkColors.current
    Box(Modifier.fillMaxSize()) {
        MaScreen("#92 · 长按气泡：自己的消息 4 项，Bot 的消息没有撤回", composer = { MaComposerRow("") }) {
            MaTextBubble("把周报整理成网页和 PDF", isUser = true)
            MaTextBubble("好的，正在整理。", isUser = false)
        }
        Column(
            verticalArrangement = Arrangement.spacedBy(10.dp),
            modifier = Modifier.fillMaxSize().background(MaScrim).padding(horizontal = 14.dp, vertical = 64.dp)
        ) {
            MaMenuLabel("Bot 的消息")
            MaTextBubble(BOT_REPLY, isUser = false)
            MaMenu(botMenu)
            Spacer(Modifier.size(18.dp))
            MaMenuLabel("自己的消息", alignEnd = true)
            MaTextBubble(USER_ASK, isUser = true)
            Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.End) { MaMenu(ownMenu) }
        }
    }
}

@Composable
private fun MaMenuLabel(text: String, alignEnd: Boolean = false) {
    val p = ArkColors.current
    Row(Modifier.fillMaxWidth(), horizontalArrangement = if (alignEnd) Arrangement.End else Arrangement.Start) {
        Text(
            text, fontSize = 11.sp, fontWeight = FontWeight.Medium, fontFamily = ArkSansFamily, color = p.textPrimary,
            modifier = Modifier.clip(CircleShape).background(p.surface).padding(horizontal = 10.dp, vertical = 3.dp)
        )
    }
}

@Composable
private fun QuoteMock() {
    MaScreen(
        "#92 · 引用：输入框上方引用条，发出后气泡带引用块",
        composer = {
            MaQuoteBar("Gemini 研究员", BOT_REPLY)
            MaComposerRow("第三处能公开吗？")
        }
    ) {
        MaTextBubble("用 Gemini 查下数据来源", isUser = true)
        MaTextBubble(BOT_REPLY, isUser = false)
        MaBubble(isUser = true) {
            MaQuoteBlock("Gemini 研究员", BOT_REPLY, onDark = true)
            MaBubbleText("前两处的链接发我一下", isUser = true)
        }
        MaBubble(isUser = false) {
            MaQuoteBlock("你", "前两处的链接发我一下", onDark = false)
            MaBubbleText("统计局年报和协会简报的链接如下。", isUser = false)
        }
    }
}

@Composable
private fun MarkdownMock() {
    MaScreen("#92 · Markdown：标题、列表、代码块、表格、引用块", composer = { MaComposerRow("") }) {
        MaTextBubble("给我一份上线前的检查清单", isUser = true)
        MaMarkdownBubble()
    }
}

@Composable
private fun RecallMock() {
    val p = ArkColors.current
    MaScreen("#92 · 撤回后：占位一行，原文回到输入框", composer = { MaComposerRow("帮我把周报第二节改短一点，控制在 200 字") }) {
        MaTextBubble("把周报整理成网页和 PDF", isUser = true)
        MaTextBubble("整理好了，网页和 PDF 都在附件里。", isUser = false)
        Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.Center) {
            Text(
                "你撤回了一条消息", fontSize = 12.sp, fontFamily = ArkSansFamily, color = p.textSecondary,
                modifier = Modifier.clip(CircleShape).background(p.subtleFill).padding(horizontal = 12.dp, vertical = 5.dp)
            )
        }
    }
}

@Composable
private fun AttachMock() {
    val p = ArkColors.current
    Box(Modifier.fillMaxSize()) {
        MaScreen(
            "#92 · 附件：+ 打开选择；选好的 pdf 先放进输入框草稿卡",
            composer = {
                MaDraftFile("合同-终版-2026.pdf", "2.4 MB · PDF · 待发送")
                MaComposerRow("看下第 3 页的违约条款", attachActive = true)
            }
        ) {
            MaTextBubble("合同发我看看", isUser = false)
        }
        Column(
            Modifier.align(Alignment.BottomStart).padding(start = 12.dp, bottom = 128.dp).width(208.dp)
                .clip(RoundedCornerShape(MaRadiusXl)).background(p.surface)
                .border(0.8.dp, p.hairline, RoundedCornerShape(MaRadiusXl)).padding(4.dp)
        ) {
            MaPickRow(Icons.Rounded.PermMedia, "图片/视频", "从相册选", p.prismBlue)
            MaPickRow(Icons.Rounded.InsertDriveFile, "文件", "PDF、表格、压缩包等", p.prismViolet)
        }
    }
}

@Composable
private fun MaPickRow(icon: androidx.compose.ui.graphics.vector.ImageVector, title: String, hint: String, tint: androidx.compose.ui.graphics.Color) {
    val p = ArkColors.current
    Row(
        verticalAlignment = Alignment.CenterVertically,
        modifier = Modifier.fillMaxWidth().clip(RoundedCornerShape(MaRadiusMd)).padding(horizontal = 10.dp, vertical = 8.dp)
    ) {
        Box(Modifier.size(32.dp).clip(CircleShape).background(tint.copy(alpha = 0.14f)), contentAlignment = Alignment.Center) {
            Icon(icon, null, tint = tint, modifier = Modifier.size(18.dp))
        }
        Spacer(Modifier.width(10.dp))
        Column {
            Text(title, fontSize = 13.sp, fontWeight = FontWeight.Medium, fontFamily = ArkSansFamily, color = p.textPrimary, maxLines = 1)
            Text(hint, fontSize = 12.sp, fontFamily = ArkSansFamily, color = p.textSecondary, maxLines = 1)
        }
    }
}

@Composable
private fun MaDraftFile(name: String, meta: String) {
    val p = ArkColors.current
    Row(
        verticalAlignment = Alignment.CenterVertically,
        modifier = Modifier.width(260.dp).clip(RoundedCornerShape(MaRadiusXl)).background(p.canvas)
            .border(0.8.dp, p.hairline, RoundedCornerShape(MaRadiusXl)).padding(start = 10.dp, top = 8.dp, bottom = 8.dp, end = 4.dp)
    ) {
        Box(Modifier.size(36.dp).clip(RoundedCornerShape(MaRadiusLg)).background(p.rose.copy(alpha = 0.14f)), contentAlignment = Alignment.Center) {
            Icon(Icons.Rounded.PictureAsPdf, null, tint = p.rose, modifier = Modifier.size(20.dp))
        }
        Column(Modifier.weight(1f).padding(horizontal = 10.dp)) {
            Text(name, fontSize = 13.sp, fontWeight = FontWeight.Medium, fontFamily = ArkSansFamily, color = p.textPrimary, maxLines = 1, overflow = TextOverflow.Ellipsis)
            Text(meta, fontSize = 11.sp, fontFamily = ArkSansFamily, color = p.textSecondary, maxLines = 1)
        }
        MaCircleButton(Icons.Rounded.Close, "移除附件", filled = false, size = 28.dp)
    }
}

@Composable
private fun CopiedMock() {
    Box(Modifier.fillMaxSize()) {
        MaScreen("#92 · 复制成功：底部全圆胶囊提示，2 秒后消失", composer = { MaComposerRow("") }) {
            MaTextBubble("用 Gemini 查下数据来源", isUser = true)
            MaTextBubble(BOT_REPLY, isUser = false)
        }
        Box(Modifier.align(Alignment.BottomCenter).padding(bottom = 76.dp)) { MaToast(Icons.Rounded.CheckCircle, "已复制") }
    }
}
