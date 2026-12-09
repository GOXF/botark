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
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.rounded.AttachFile
import androidx.compose.material.icons.rounded.CheckCircle
import androidx.compose.material.icons.rounded.Close
import androidx.compose.material.icons.rounded.Description
import androidx.compose.material.icons.rounded.KeyboardArrowUp
import androidx.compose.material.icons.rounded.TableChart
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
import com.qybaihe.botark.model.PlatformId
import com.qybaihe.botark.ui.components.PlatformIcon
import com.qybaihe.botark.ui.theme.ArkColors
import com.qybaihe.botark.ui.theme.ArkMonoFamily
import com.qybaihe.botark.ui.theme.ArkSansFamily
import com.qybaihe.botark.ui.theme.BotArkTheme
import org.junit.Rule
import org.junit.Test

/**
 * Mock registry for #93 (long-message fold, draft kept, in-chat search, export), fake data, light + dark.
 * Test source set only: nothing here ships. Temporary Mock Composables in ReadingKit.kt + MsgActionsKit.kt.
 */
class ReadingMock {
    @get:Rule
    val paparazzi = Paparazzi(deviceConfig = DeviceConfig.PIXEL_5, theme = "android:Theme.Material.Light.NoActionBar")

    private fun shot(name: String, dark: Boolean, body: @Composable () -> Unit) =
        paparazzi.snapshot("p93-$name-${if (dark) "dark" else "light"}") { BotArkTheme(darkTheme = dark) { body() } }

    @Test fun foldLight() = shot("1-fold", false) { FoldMock() }
    @Test fun foldDark() = shot("1-fold", true) { FoldMock() }
    @Test fun unfoldLight() = shot("2-unfold", false) { UnfoldMock() }
    @Test fun unfoldDark() = shot("2-unfold", true) { UnfoldMock() }
    @Test fun draftListLight() = shot("3-draft-list", false) { DraftListMock() }
    @Test fun draftListDark() = shot("3-draft-list", true) { DraftListMock() }
    @Test fun draftChatLight() = shot("4-draft-chat", false) { DraftChatMock() }
    @Test fun draftChatDark() = shot("4-draft-chat", true) { DraftChatMock() }
    @Test fun searchLight() = shot("5-search", false) { SearchMock() }
    @Test fun searchDark() = shot("5-search", true) { SearchMock() }
    @Test fun exportLight() = shot("6-export", false) { ExportMock() }
    @Test fun exportDark() = shot("6-export", true) { ExportMock() }
    @Test fun exportedLight() = shot("7-exported", false) { ExportedMock() }
    @Test fun exportedDark() = shot("7-exported", true) { ExportedMock() }
}

private val LONG_LINES: List<String> = buildList {
    val sections = listOf(
        "一、构建" to listOf("确认版本号已升到 1.4.2", "跑完 typecheck 和单测", "electron-vite build 通过", "检查更新日志有没有漏项", "安卓 CI 编译通过", "测试包解压到单独目录"),
        "二、真机" to listOf("Windows 便携包解压试跑", "看 update.log 有没有报错", "安卓包扫码连上电脑", "断网重连后消息不丢", "深色模式过一遍主要页面", "perf.log 没有长卡顿"),
        "三、功能" to listOf("群聊轮转跑一遍假平台", "附件 72MB 上限有提示", "撤回后原文回到输入框", "引用回复带上引用块", "Markdown 表格能横滑", "再发一次不重复"),
        "四、收尾" to listOf("截图发给测试群确认", "备份上一版安装包", "写好交接 state.md", "追加 log.md 一行", "打 tag 前问用户", "发版后报版本号")
    )
    add("上线前检查清单（共 4 节，24 项）")
    sections.forEach { (head, items) ->
        add(""); add(head)
        items.forEachIndexed { i, t -> add("${i + 1}. $t") }
        add("小结：本节 6 项全部打勾再进下一节。")
    }
    add("")
    add("有任何一项不过，先停下来记到交接里，不要硬发版。")
    add("需要的话我可以把这份清单导出成表格。")
}

@Composable
private fun FoldMock() {
    RdChatScreen("#93 · 长消息折叠：超过阈值只显示前 12 行，点「展开全文」") {
        MaTextBubble("给我一份完整的上线前检查清单", isUser = true)
        RdFoldedBubble(LONG_LINES, visibleLines = 12)
        MaTextBubble("好，先看第一节", isUser = true)
    }
}

@Composable
private fun UnfoldMock() {
    val p = ArkColors.current
    Box(Modifier.fillMaxSize()) {
        RdChatScreen("#93 · 展开后：气泡末尾「收起」，滑到中间时顶部浮一个收起钮", anchorBottom = true) {
            MaBubble(isUser = false) {
                Text(LONG_LINES.joinToString("\n"), fontSize = 14.sp, lineHeight = 20.sp, fontFamily = ArkSansFamily, color = p.textPrimary)
                RdFoldToggle("收起", Icons.Rounded.KeyboardArrowUp)
            }
            MaTextBubble("好，先看第一节", isUser = true)
        }
        Box(Modifier.align(Alignment.TopCenter).padding(top = 114.dp)) {
            Row(
                verticalAlignment = Alignment.CenterVertically,
                modifier = Modifier.clip(CircleShape).background(p.surface).border(0.8.dp, p.hairline, CircleShape)
                    .padding(start = 12.dp, end = 8.dp, top = 6.dp, bottom = 6.dp)
            ) {
                Text("收起这条长消息", fontSize = 12.sp, fontWeight = FontWeight.Medium, fontFamily = ArkSansFamily, color = p.textPrimary, maxLines = 1)
                Icon(Icons.Rounded.KeyboardArrowUp, null, tint = p.textSecondary, modifier = Modifier.size(18.dp))
            }
        }
    }
}

@Composable
private fun DraftListMock() {
    val p = ArkColors.current
    Column(Modifier.fillMaxSize().background(p.canvas)) {
        Text(
            "#93 · 退出聊天后：列表里这个 Bot 显示「草稿」和附件数", fontSize = 11.sp, fontFamily = ArkMonoFamily, color = p.textTertiary,
            modifier = Modifier.padding(start = 18.dp, top = 18.dp, end = 18.dp, bottom = 6.dp)
        )
        Text("BotArk", fontSize = 28.sp, fontWeight = FontWeight.SemiBold, fontFamily = ArkSansFamily, color = p.textPrimary, modifier = Modifier.padding(horizontal = 18.dp, vertical = 8.dp))
        Column(
            Modifier.padding(horizontal = 14.dp).clip(RoundedCornerShape(MaRadius2xl)).background(p.surface)
                .border(0.8.dp, p.hairline, RoundedCornerShape(MaRadius2xl))
        ) {
            ListRow(PlatformId.GROK, "Grok 写手", "已整理成三段，要不要再压缩？", "20:58")
            ListRow(PlatformId.GEMINI, "Gemini 研究员", "帮我把周报第二节改短一点，控制在 200 字", "20:41", draft = true, files = 1)
            ListRow(PlatformId.HARK, "Hark 管家", "明早 9:00 的会议提醒已设好。", "19:30")
            ListRow(PlatformId.DS_BOT, "DeepSeek 代码", "单测都过了，PR 已推。", "昨天", last = true)
        }
    }
}

@Composable
private fun ListRow(platform: PlatformId, name: String, preview: String, time: String, draft: Boolean = false, files: Int = 0, last: Boolean = false) {
    val p = ArkColors.current
    Column {
        Row(verticalAlignment = Alignment.CenterVertically, modifier = Modifier.fillMaxWidth().padding(horizontal = 14.dp, vertical = 12.dp)) {
            Box(Modifier.size(40.dp).clip(RoundedCornerShape(13.dp)).background(p.subtleFill), contentAlignment = Alignment.Center) {
                PlatformIcon(platform = platform, size = 24.dp)
            }
            Spacer(Modifier.width(12.dp))
            Column(Modifier.weight(1f)) {
                Row(verticalAlignment = Alignment.CenterVertically) {
                    Text(name, fontSize = 15.sp, fontWeight = FontWeight.SemiBold, fontFamily = ArkSansFamily, color = p.textPrimary, maxLines = 1, modifier = Modifier.weight(1f))
                    Text(time, fontSize = 12.sp, fontFamily = ArkSansFamily, color = p.textTertiary, maxLines = 1)
                }
                Row(verticalAlignment = Alignment.CenterVertically) {
                    if (draft) Text("草稿：", fontSize = 13.sp, fontWeight = FontWeight.Medium, fontFamily = ArkSansFamily, color = p.accent, maxLines = 1)
                    Text(preview, fontSize = 13.sp, fontFamily = ArkSansFamily, color = p.textSecondary, maxLines = 1, overflow = TextOverflow.Ellipsis, modifier = Modifier.weight(1f))
                    if (files > 0) {
                        Spacer(Modifier.width(6.dp))
                        Icon(Icons.Rounded.AttachFile, null, tint = p.textSecondary, modifier = Modifier.size(14.dp))
                        Text("$files", fontSize = 12.sp, fontFamily = ArkSansFamily, color = p.textSecondary)
                    }
                }
            }
        }
        if (!last) Box(Modifier.padding(start = 66.dp).fillMaxWidth().height(0.8.dp).background(p.hairline))
    }
}

@Composable
private fun DraftChatMock() {
    val p = ArkColors.current
    RdChatScreen(
        "#93 · 再进来：文字和附件原样回到输入框（按 Bot 各存一份）",
        composer = {
            Text("草稿已恢复 · 20:41 保存", fontSize = 11.sp, fontFamily = ArkSansFamily, color = p.textTertiary, modifier = Modifier.padding(start = 4.dp))
            DraftFile("周报-第48周.xlsx", "86 KB · 表格 · 待发送")
            MaComposerRow("帮我把周报第二节改短一点，控制在 200 字", attachActive = true)
        }
    ) {
        MaTextBubble("把周报整理成网页和 PDF", isUser = true)
        MaTextBubble("整理好了，网页和 PDF 都在附件里。第二节偏长，需要的话我可以压缩。", isUser = false)
    }
}

@Composable
private fun DraftFile(name: String, meta: String) {
    val p = ArkColors.current
    Row(
        verticalAlignment = Alignment.CenterVertically,
        modifier = Modifier.width(260.dp).clip(RoundedCornerShape(MaRadiusXl)).background(p.canvas)
            .border(0.8.dp, p.hairline, RoundedCornerShape(MaRadiusXl)).padding(start = 10.dp, top = 8.dp, bottom = 8.dp, end = 4.dp)
    ) {
        Box(Modifier.size(36.dp).clip(RoundedCornerShape(MaRadiusLg)).background(p.emerald.copy(alpha = 0.14f)), contentAlignment = Alignment.Center) {
            Icon(Icons.Rounded.TableChart, null, tint = p.emerald, modifier = Modifier.size(20.dp))
        }
        Column(Modifier.weight(1f).padding(horizontal = 10.dp)) {
            Text(name, fontSize = 13.sp, fontWeight = FontWeight.Medium, fontFamily = ArkSansFamily, color = p.textPrimary, maxLines = 1, overflow = TextOverflow.Ellipsis)
            Text(meta, fontSize = 11.sp, fontFamily = ArkSansFamily, color = p.textSecondary, maxLines = 1)
        }
        MaCircleButton(Icons.Rounded.Close, "移除附件", filled = false, size = 28.dp)
    }
}

@Composable
private fun SearchMock() {
    val q = "周报"
    RdChatScreen("#93 · 聊天内搜索：命中都淡蓝，当前第 2 条实底并跳到这里", top = { RdSearchBar(q, current = 2, total = 5) }) {
        RdRichBubble(rdHighlight("把周报整理成网页和 PDF", q, onDark = true), isUser = true)
        RdRichBubble(rdHighlight("整理好了，网页和 PDF 都在附件里。", q), isUser = false)
        RdRichBubble(rdHighlight("周报第二节太长了，压到 200 字以内", q, currentHit = 0, onDark = true), isUser = true, focused = true)
        RdRichBubble(rdHighlight("已压缩：第二节现在 186 字，其他节没动。要我顺便把周报标题也统一成「第 48 周」吗？", q), isUser = false)
        RdRichBubble(rdHighlight("好，下周报也照这个格式", q, onDark = true), isUser = true)
    }
}

@Composable
private fun ExportMock() {
    val p = ArkColors.current
    Box(Modifier.fillMaxSize()) {
        RdChatScreen("#93 · 导出：顶栏「更多」→ 导出会话，底部弹层选范围", top = { RdTopBar(moreActive = true) }) {
            MaTextBubble("把周报整理成网页和 PDF", isUser = true)
            MaTextBubble("整理好了，网页和 PDF 都在附件里。", isUser = false)
        }
        Box(Modifier.fillMaxSize().background(MaScrim))
        Column(
            verticalArrangement = Arrangement.spacedBy(12.dp),
            modifier = Modifier.align(Alignment.BottomCenter).fillMaxWidth()
                .clip(RoundedCornerShape(topStart = MaRadius2xl, topEnd = MaRadius2xl)).background(p.surface)
                .padding(start = 18.dp, end = 18.dp, top = 10.dp, bottom = 18.dp)
        ) {
            Box(Modifier.align(Alignment.CenterHorizontally).size(36.dp, 4.dp).clip(CircleShape).background(p.hairline))
            Column {
                Text("导出会话", fontSize = 17.sp, fontWeight = FontWeight.SemiBold, fontFamily = ArkSansFamily, color = p.textPrimary)
                Text("Gemini 研究员 · 共 312 条 · Markdown 文本", fontSize = 12.sp, fontFamily = ArkSansFamily, color = p.textSecondary)
            }
            Segmented(listOf("全部 312 条", "最近 50 条", "今天 18 条"), selected = 0)
            SwitchRow("带上时间", true)
            SwitchRow("带上附件文件名", true)
            Column(
                Modifier.fillMaxWidth().clip(RoundedCornerShape(MaRadiusLg)).background(p.subtleFill).padding(10.dp)
            ) {
                listOf("# Gemini 研究员", "> 导出于 2026-12-06 21:30 北京", "", "**你** · 12-06 20:12", "把周报整理成网页和 PDF", "**Gemini 研究员** · 12-06 20:13", "整理好了…").forEach {
                    Text(it, fontSize = 11.sp, lineHeight = 15.sp, fontFamily = ArkMonoFamily, color = p.textSecondary, maxLines = 1, overflow = TextOverflow.Ellipsis)
                }
            }
            Row(horizontalArrangement = Arrangement.spacedBy(10.dp)) {
                SheetButton("存到手机", primary = false, modifier = Modifier.weight(1f))
                SheetButton("分享…", primary = true, modifier = Modifier.weight(1f))
            }
            RdSystemNote("「分享…」打开系统分享面板（系统界面，效果图画不出来）")
        }
    }
}

@Composable
private fun Segmented(options: List<String>, selected: Int) {
    val p = ArkColors.current
    Row(Modifier.fillMaxWidth().clip(CircleShape).background(p.subtleFill).padding(3.dp)) {
        options.forEachIndexed { i, o ->
            Box(
                Modifier.weight(1f).clip(CircleShape).then(if (i == selected) Modifier.background(p.surface).border(0.8.dp, p.hairline, CircleShape) else Modifier)
                    .padding(vertical = 7.dp),
                contentAlignment = Alignment.Center
            ) {
                Text(o, fontSize = 13.sp, fontWeight = if (i == selected) FontWeight.Medium else FontWeight.Normal, fontFamily = ArkSansFamily,
                    color = if (i == selected) p.textPrimary else p.textSecondary, maxLines = 1)
            }
        }
    }
}

@Composable
private fun SwitchRow(label: String, on: Boolean) {
    val p = ArkColors.current
    Row(verticalAlignment = Alignment.CenterVertically, modifier = Modifier.fillMaxWidth()) {
        Text(label, fontSize = 14.sp, fontFamily = ArkSansFamily, color = p.textPrimary, modifier = Modifier.weight(1f))
        Box(Modifier.size(40.dp, 24.dp).clip(CircleShape).background(if (on) p.accent else p.subtleFill).padding(3.dp)) {
            Box(Modifier.align(if (on) Alignment.CenterEnd else Alignment.CenterStart).size(18.dp).clip(CircleShape).background(p.porcelain))
        }
    }
}

@Composable
private fun SheetButton(label: String, primary: Boolean, modifier: Modifier = Modifier) {
    val p = ArkColors.current
    Box(
        modifier.height(42.dp).clip(CircleShape).background(if (primary) p.ink else p.subtleFill),
        contentAlignment = Alignment.Center
    ) {
        Text(label, fontSize = 14.sp, fontWeight = FontWeight.Medium, fontFamily = ArkSansFamily, color = if (primary) p.onInk else p.textPrimary, maxLines = 1)
    }
}

@Composable
private fun ExportedMock() {
    val p = ArkColors.current
    Box(Modifier.fillMaxSize()) {
        RdChatScreen("#93 · 导出完成：底部胶囊提示 + 文件卡，可再打开或分享") {
            MaTextBubble("把周报整理成网页和 PDF", isUser = true)
            MaTextBubble("整理好了，网页和 PDF 都在附件里。", isUser = false)
        }
        Column(
            horizontalAlignment = Alignment.CenterHorizontally, verticalArrangement = Arrangement.spacedBy(10.dp),
            modifier = Modifier.align(Alignment.BottomCenter).padding(start = 14.dp, end = 14.dp, bottom = 76.dp)
        ) {
            Row(
                verticalAlignment = Alignment.CenterVertically,
                modifier = Modifier.fillMaxWidth().clip(RoundedCornerShape(MaRadiusXl)).background(p.surface)
                    .border(0.8.dp, p.hairline, RoundedCornerShape(MaRadiusXl)).padding(10.dp)
            ) {
                Box(Modifier.size(36.dp).clip(RoundedCornerShape(MaRadiusLg)).background(p.accent.copy(alpha = 0.12f)), contentAlignment = Alignment.Center) {
                    Icon(Icons.Rounded.Description, null, tint = p.accent, modifier = Modifier.size(20.dp))
                }
                Column(Modifier.weight(1f).padding(horizontal = 10.dp)) {
                    Text("Gemini研究员-20261206.md", fontSize = 13.sp, fontWeight = FontWeight.Medium, fontFamily = ArkSansFamily, color = p.textPrimary, maxLines = 1, overflow = TextOverflow.Ellipsis)
                    Text("18 KB · 312 条 · 已存到 下载/BotArk", fontSize = 11.sp, fontFamily = ArkSansFamily, color = p.textSecondary, maxLines = 1, overflow = TextOverflow.Ellipsis)
                }
                Text("打开", fontSize = 13.sp, fontWeight = FontWeight.Medium, fontFamily = ArkSansFamily, color = p.accent, modifier = Modifier.padding(horizontal = 6.dp))
                Text("分享", fontSize = 13.sp, fontWeight = FontWeight.Medium, fontFamily = ArkSansFamily, color = p.accent, modifier = Modifier.padding(horizontal = 6.dp))
            }
            MaToast(Icons.Rounded.CheckCircle, "已导出 312 条")
        }
    }
}
