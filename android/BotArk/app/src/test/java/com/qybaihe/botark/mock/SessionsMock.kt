package com.qybaihe.botark.mock

import androidx.compose.foundation.background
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
import androidx.compose.material.icons.rounded.Add
import androidx.compose.material.icons.rounded.Computer
import androidx.compose.material.icons.rounded.Language
import androidx.compose.material.icons.rounded.Search
import androidx.compose.material.icons.rounded.Shield
import androidx.compose.material3.Icon
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.text.font.FontWeight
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
 * Mock registry for #94 (switch past sessions, option buttons, interactive cards), fake data, light + dark.
 * Test source set only: nothing here ships. Building blocks in SessionsKit.kt + ReadingKit.kt + MsgActionsKit.kt.
 */
class SessionsMock {
    @get:Rule
    val paparazzi = Paparazzi(deviceConfig = DeviceConfig.PIXEL_5, theme = "android:Theme.Material.Light.NoActionBar")

    private fun shot(name: String, dark: Boolean, body: @Composable () -> Unit) =
        paparazzi.snapshot("p94-$name-${if (dark) "dark" else "light"}") { BotArkTheme(darkTheme = dark) { body() } }

    @Test fun entryLight() = shot("1-entry", false) { EntryMock() }
    @Test fun entryDark() = shot("1-entry", true) { EntryMock() }
    @Test fun switcherLight() = shot("2-switcher", false) { SwitcherMock() }
    @Test fun switcherDark() = shot("2-switcher", true) { SwitcherMock() }
    @Test fun optionsLight() = shot("3-options", false) { OptionsMock() }
    @Test fun optionsDark() = shot("3-options", true) { OptionsMock() }
    @Test fun cardsLight() = shot("4-cards", false) { CardsMock() }
    @Test fun cardsDark() = shot("4-cards", true) { CardsMock() }
}

@Composable
private fun EntryMock() {
    RdChatScreen("#94 · 顶栏：名字下面是当前会话标题，点它或时钟钮打开历史会话", top = { SsTopBar() }) {
        RdSystemNote("会话「周报第 48 周」 · 电脑上 12-04 开始")
        MaTextBubble("把周报整理成网页和 PDF", isUser = true)
        MaTextBubble("整理好了，网页和 PDF 都在附件里。第二节偏长，需要的话我可以压缩。", isUser = false)
        MaTextBubble("第二节压到 200 字", isUser = true)
        MaTextBubble("已压缩到 196 字，其余不变。", isUser = false)
    }
}

@Composable
private fun SwitcherMock() {
    val p = ArkColors.current
    Box(Modifier.fillMaxSize()) {
        RdChatScreen("#94 · 历史会话：底部弹层，可搜索，当前会话有标记", top = { SsTopBar(historyActive = true) }) {
            MaTextBubble("把周报整理成网页和 PDF", isUser = true)
            MaTextBubble("整理好了，网页和 PDF 都在附件里。", isUser = false)
        }
        Box(Modifier.fillMaxSize().background(MaScrim))
        Column(
            Modifier.align(Alignment.BottomCenter).fillMaxWidth()
                .clip(RoundedCornerShape(topStart = 24.dp, topEnd = 24.dp)).background(p.surface)
                .padding(start = 12.dp, end = 12.dp, top = 8.dp, bottom = 14.dp)
        ) {
            Box(Modifier.align(Alignment.CenterHorizontally).size(width = 36.dp, height = 4.dp).clip(CircleShape).background(p.hairline))
            Row(verticalAlignment = Alignment.CenterVertically, modifier = Modifier.fillMaxWidth().padding(start = 12.dp, end = 4.dp, top = 12.dp, bottom = 10.dp)) {
                Column(Modifier.weight(1f)) {
                    Text("历史会话", fontSize = 17.sp, fontWeight = FontWeight.SemiBold, fontFamily = ArkSansFamily, color = p.textPrimary)
                    Text("Gemini 研究员 · 共 37 个，来自电脑", fontSize = 12.sp, fontFamily = ArkSansFamily, color = p.textSecondary)
                }
                Row(
                    verticalAlignment = Alignment.CenterVertically,
                    modifier = Modifier.clip(CircleShape).background(p.ink).padding(start = 10.dp, end = 14.dp, top = 7.dp, bottom = 7.dp)
                ) {
                    Icon(Icons.Rounded.Add, null, tint = p.onInk, modifier = Modifier.size(16.dp))
                    Spacer(Modifier.width(4.dp))
                    Text("新会话", fontSize = 13.sp, fontWeight = FontWeight.Medium, fontFamily = ArkSansFamily, color = p.onInk)
                }
            }
            Row(
                verticalAlignment = Alignment.CenterVertically,
                modifier = Modifier.fillMaxWidth().padding(horizontal = 4.dp).clip(CircleShape).background(p.subtleFill).padding(horizontal = 12.dp, vertical = 9.dp)
            ) {
                Icon(Icons.Rounded.Search, null, tint = p.textTertiary, modifier = Modifier.size(18.dp))
                Spacer(Modifier.width(8.dp))
                Text("搜标题", fontSize = 14.sp, fontFamily = ArkSansFamily, color = p.textTertiary)
            }
            SsGroupLabel("今天")
            SsSessionRow("周报第 48 周", "已压缩到 196 字，其余不变。", "20:58", current = true)
            SsSessionRow("安卓第三批的接口设计", "会话列表建议按需拉取，每页 20 个…", "16:12")
            SsGroupLabel("昨天")
            SsSessionRow("北京周末去哪儿", "推荐三条线路：颐和园、798、…", "21:40")
            SsSessionRow("Paparazzi 截图字体问题", "换成项目内置字体后中文正常了。", "10:05", onPhoneOnly = "记录较长 · 点开时从电脑拉取", last = true)
            SsGroupLabel("更早")
            SsSessionRow("年终总结提纲", "一、今年做成的三件事 …", "11-28", last = true)
            Text(
                "向上滑加载更早的会话", fontSize = 12.sp, fontFamily = ArkSansFamily, color = p.textTertiary,
                modifier = Modifier.align(Alignment.CenterHorizontally).padding(top = 10.dp)
            )
        }
    }
}

@Composable
private fun OptionsMock() {
    val p = ArkColors.current
    RdChatScreen(
        "#94 · 选项按钮：点一个 → 它变实心带勾，其余变灰不能再点",
        top = { SsTopBar() },
        anchorBottom = true,
        composer = { MaComposerRow("", placeholder = "或者直接输入你的回答…") }
    ) {
        MaTextBubble("帮我订周六去上海的高铁", isUser = true)
        MaBubble(isUser = false) {
            MaBubbleText("周六上午有三个车次还有二等座，选哪个？", isUser = false)
            SsOption("G1 · 07:00 出发 · 4 小时 28 分", OptState.OTHER)
            SsOption("G3 · 09:00 出发 · 4 小时 24 分", OptState.CHOSEN)
            SsOption("G7 · 11:00 出发 · 4 小时 30 分", OptState.OTHER)
            SsStatus("已在手机上选择 · 电脑已执行 · 20:52", p.emerald)
        }
        MaTextBubble("G3 · 09:00 出发 · 4 小时 24 分", isUser = true)
        MaBubble(isUser = false) {
            MaBubbleText("好的，靠窗还是过道？", isUser = false)
            SsOption("靠窗", OptState.SENDING)
            SsOption("过道", OptState.IDLE)
            SsOption("都行", OptState.IDLE)
            SsStatus("正在交给电脑…", p.amber)
        }
    }
}

@Composable
private fun CardsMock() {
    val p = ArkColors.current
    RdChatScreen("#94 · 互动卡片：确认卡可直接点；进度卡只看，操作在电脑上", top = { SsTopBar() }, anchorBottom = true) {
        MaTextBubble("把这份周报传到我的 GitHub 仓库", isUser = true)
        SsCard(Icons.Rounded.Shield, p.amber, "允许 Gemini 访问 github.com？", "要上传 1 个文件：周报-第48周.pdf") {
            Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                SsPill("允许一次", primary = true)
                SsPill("总是允许")
                SsPill("拒绝")
            }
            Text("点了以后由电脑执行，结果回到这里。", fontSize = 12.sp, fontFamily = ArkSansFamily, color = p.textTertiary)
        }
        SsCard(Icons.Rounded.Language, p.accent, "正在浏览器里上传", "github.com/GOXF/weekly · 第 3 步，共 5 步") {
            SsProgress(0.6f)
            Row(verticalAlignment = Alignment.CenterVertically) {
                Icon(Icons.Rounded.Computer, null, tint = p.textTertiary, modifier = Modifier.size(16.dp))
                Spacer(Modifier.width(6.dp))
                Text("实时画面只在电脑上看", fontSize = 12.sp, fontFamily = ArkSansFamily, color = p.textSecondary, modifier = Modifier.weight(1f))
                SsPill("在电脑上打开", enabled = false)
            }
        }
        SsCard(Icons.Rounded.Shield, p.emerald, "已允许一次", "github.com · 你在手机上点的 · 20:55") {
            SsStatus("已完成：周报-第48周.pdf 已上传", p.emerald)
        }
    }
}
