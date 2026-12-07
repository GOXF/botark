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
import androidx.compose.material.icons.rounded.CheckBox
import androidx.compose.material.icons.rounded.CloudOff
import androidx.compose.material.icons.rounded.Computer
import androidx.compose.material.icons.rounded.ErrorOutline
import androidx.compose.material.icons.rounded.FolderZip
import androidx.compose.material.icons.rounded.Hub
import androidx.compose.material.icons.rounded.Key
import androidx.compose.material.icons.rounded.SmartToy
import androidx.compose.material.icons.rounded.SystemUpdate
import androidx.compose.material.icons.rounded.WifiOff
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
import com.qybaihe.botark.ui.theme.ArkMonoFamily
import com.qybaihe.botark.ui.theme.ArkSansFamily
import com.qybaihe.botark.ui.theme.BotArkTheme
import org.junit.Rule
import org.junit.Test

/**
 * Mock registry for #96 (MCP control entry: external AI on the phone drives BotArk on the desktop), fake data, light + dark.
 * Test source set only: nothing here ships. Building blocks in McpKit.kt + SessionsKit.kt + ReadingKit.kt + MsgActionsKit.kt.
 */
class McpMock {
    @get:Rule
    val paparazzi = Paparazzi(deviceConfig = DeviceConfig.PIXEL_5, theme = "android:Theme.Material.Light.NoActionBar")

    private fun shot(name: String, dark: Boolean, body: @Composable () -> Unit) =
        paparazzi.snapshot("p96-$name-${if (dark) "dark" else "light"}") { BotArkTheme(darkTheme = dark) { body() } }

    @Test fun entryLight() = shot("1-entry", false) { EntryMock() }
    @Test fun entryDark() = shot("1-entry", true) { EntryMock() }
    @Test fun connectLight() = shot("2-connect", false) { ConnectMock() }
    @Test fun connectDark() = shot("2-connect", true) { ConnectMock() }
    @Test fun accessLight() = shot("3-access", false) { AccessMock() }
    @Test fun accessDark() = shot("3-access", true) { AccessMock() }
    @Test fun confirmLight() = shot("4-confirm", false) { ConfirmMock() }
    @Test fun confirmDark() = shot("4-confirm", true) { ConfirmMock() }
    @Test fun chatLight() = shot("5-chat", false) { ChatMock() }
    @Test fun chatDark() = shot("5-chat", true) { ChatMock() }
    @Test fun offlineLight() = shot("6-offline", false) { OfflineMock() }
    @Test fun offlineDark() = shot("6-offline", true) { OfflineMock() }
    @Test fun errorsLight() = shot("7-errors", false) { ErrorsMock() }
    @Test fun errorsDark() = shot("7-errors", true) { ErrorsMock() }
}

private const val ADDR_LAN = "http://192.168.1.8:47321/mcp"
private const val ADDR_RELAY = "https://botark-m.haisiku.com/mcp"

/** Simplified desktop card at the top of 「同步」 (the real one is the dark hero card). */
@Composable
private fun DesktopCard(online: Boolean = true) {
    val p = ArkColors.current
    McCard {
        McRow(Icons.Rounded.Computer, if (online) p.emerald else p.textTertiary, "GOXF-PC",
            if (online) "在线 · Wi-Fi 直连 · 6 个 Bot" else "离线 · 上次在线 11:58", trailing = {})
    }
}

@Composable
private fun EntryMock() {
    val p = ArkColors.current
    McPage("#96 · 入口：「同步」页电脑卡片下面新增「MCP 控制」一行", "同步", back = false) {
        DesktopCard()
        McSection("MCP 控制")
        McCard {
            McRow(Icons.Rounded.Hub, p.accent, "让手机上的 AI 遥控电脑", "已开 · 只读 · Claude 在用")
        }
        McHint("在 Claude、Hark 等支持 MCP 的 App 里填地址和口令，它就能看 Bot、读消息；给了权限还能替你发消息。")
        McSection("离线同步包")
        McCard { McRow(Icons.Rounded.FolderZip, p.textSecondary, "导入 .botark-sync 加密包", "离线文件") }
    }
}

@Composable
private fun ConnectMock() {
    val p = ArkColors.current
    McPage("#96 · 连接：开关 + 地址 + 口令，一键复制给外部 AI", "MCP 控制") {
        McCard {
            McSwitchRow("允许外部 AI 连接", "服务在电脑上跑，这里改了电脑跟着改", on = true)
            McDot(p.emerald, "运行中 · 电脑 GOXF-PC")
        }
        McSection("地址")
        McCard {
            McSegmented(listOf("在家 · Wi-Fi 直连", "出门 · 中转"), selected = 0)
            McCopyField(ADDR_LAN)
            McHint("出门时用中转地址：$ADDR_RELAY")
        }
        McSection("口令")
        McCard {
            Row(verticalAlignment = Alignment.CenterVertically) {
                Box(Modifier.weight(1f)) { McCopyField("••••••••••••  k7Q2") }
                Spacer(Modifier.width(8.dp))
                SsPill("换新")
            }
            McHint("与手机配对口令分开。换新后，已连上的 AI 要重新填。")
        }
        Box(Modifier.fillMaxWidth().clip(CircleShape).background(p.ink).padding(vertical = 11.dp), contentAlignment = Alignment.Center) {
            Text("复制地址和口令（一起）", fontSize = 14.sp, fontWeight = FontWeight.Medium, fontFamily = ArkSansFamily, color = p.onInk)
        }
    }
}

@Composable
private fun AccessMock() {
    val p = ArkColors.current
    McPage("#96 · 权限与记录：默认只读；谁连着、做了什么都看得到", "MCP 控制") {
        McSection("权限")
        McCard {
            McSegmented(listOf("只读", "可发消息"), selected = 1)
            McHint("只读：看 Bot、看会话、读消息。\n可发消息：另外能发消息、再发一次、撤回。")
            McSwitchRow("每条先问我", "发之前在手机上弹出确认", on = true)
        }
        McSection("正在用的 AI")
        McCard {
            McRow(Icons.Rounded.SmartToy, p.accent, "Claude", "手机 · 刚刚", trailing = { SsPill("断开") })
            McRow(Icons.Rounded.SmartToy, p.textSecondary, "Hark", "手机 · 3 小时前", trailing = { SsPill("断开") })
        }
        McSection("最近操作")
        McCard {
            McLogRow("12:21", "Claude 给「Gemini 研究员」发了一条", "你允许了", p.emerald)
            McLogRow("12:20", "Claude 读了「周报第 48 周」最近 20 条")
            McLogRow("12:18", "Claude 列出了 Bot（6 个）")
            McLogRow("12:05", "Hark 想撤回一条", "你拒绝了", p.rose)
        }
    }
}

@Composable
private fun ConfirmMock() {
    val p = ArkColors.current
    Box(Modifier.fillMaxSize()) {
        RdChatScreen("#96 · 确认：外部 AI 要发消息时弹底部卡片，不点 2 分钟后自动拒绝", top = { SsTopBar() }) {
            MaTextBubble("把周报整理成网页和 PDF", isUser = true)
            MaTextBubble("整理好了，网页和 PDF 都在附件里。", isUser = false)
        }
        Box(Modifier.fillMaxSize().background(MaScrim))
        Column(
            verticalArrangement = Arrangement.spacedBy(12.dp),
            modifier = Modifier.align(Alignment.BottomCenter).fillMaxWidth()
                .clip(RoundedCornerShape(topStart = 24.dp, topEnd = 24.dp)).background(p.surface)
                .padding(start = 18.dp, end = 18.dp, top = 8.dp, bottom = 18.dp)
        ) {
            Box(Modifier.align(Alignment.CenterHorizontally).size(width = 36.dp, height = 4.dp).clip(CircleShape).background(p.hairline))
            Row(verticalAlignment = Alignment.CenterVertically) {
                McIconBadge(Icons.Rounded.SmartToy, p.amber)
                Spacer(Modifier.width(10.dp))
                Column(Modifier.weight(1f)) {
                    Text("Claude 想替你发一条消息", fontSize = 15.sp, fontWeight = FontWeight.SemiBold, fontFamily = ArkSansFamily, color = p.textPrimary)
                    Text("发给 Gemini 研究员 · 周报第 48 周", fontSize = 12.sp, fontFamily = ArkSansFamily, color = p.textSecondary)
                }
            }
            Text(
                "第二节再压到 150 字，保留数据表。", fontSize = 14.sp, lineHeight = 20.sp, fontFamily = ArkSansFamily, color = p.textPrimary,
                modifier = Modifier.fillMaxWidth().clip(RoundedCornerShape(MaRadiusXl)).background(p.subtleFill).padding(12.dp)
            )
            Row(verticalAlignment = Alignment.CenterVertically) {
                Icon(Icons.Rounded.CheckBox, null, tint = p.accent, modifier = Modifier.size(20.dp))
                Spacer(Modifier.width(8.dp))
                Text("这个会话 30 分钟内不再问", fontSize = 13.sp, fontFamily = ArkSansFamily, color = p.textPrimary)
            }
            Row(horizontalArrangement = Arrangement.spacedBy(10.dp)) {
                SsPill("拒绝", modifier = Modifier.weight(1f))
                SsPill("允许发送", primary = true, modifier = Modifier.weight(1f))
            }
            Text("1:52 后自动拒绝 · 电脑上也能点", fontSize = 12.sp, fontFamily = ArkSansFamily, color = p.textTertiary, modifier = Modifier.align(Alignment.CenterHorizontally))
        }
    }
}

@Composable
private fun ChatMock() {
    val p = ArkColors.current
    RdChatScreen("#96 · 聊天里：外部 AI 发的消息带来源标记，回复照常同步", top = { SsTopBar() }, anchorBottom = true) {
        MaTextBubble("整理好了，网页和 PDF 都在附件里。第二节偏长，需要的话我可以压缩。", isUser = false)
        Column(horizontalAlignment = Alignment.End, modifier = Modifier.fillMaxWidth()) {
            MaTextBubble("第二节再压到 150 字，保留数据表。", isUser = true)
            Spacer(Modifier.size(4.dp))
            Row(verticalAlignment = Alignment.CenterVertically) {
                SsTag("经 Claude（MCP）", p.accent)
                Spacer(Modifier.width(6.dp))
                Text("你在手机上允许 · 12:21", fontSize = 11.sp, fontFamily = ArkSansFamily, color = p.textTertiary)
            }
        }
        MaTextBubble("已压到 148 字，数据表保留不动。", isUser = false)
        RdSystemNote("Claude 已读取这条回复 · 12:22")
    }
}

@Composable
private fun OfflineMock() {
    val p = ArkColors.current
    McPage("#96 · 电脑离线：开关和地址变灰，外部 AI 也连不上", "MCP 控制") {
        McBanner(Icons.Rounded.WifiOff, p.textSecondary, "电脑离线", "MCP 服务跑在电脑上，电脑开机并打开 BotArk 后自动恢复。上次在线 11:58。", action = "重连")
        McCard(dim = true) {
            McSwitchRow("允许外部 AI 连接", "电脑在线时才能改", on = true, enabled = false)
            McDot(p.textTertiary, "已停止 · 等电脑上线")
        }
        McSection("地址")
        McCard(dim = true) {
            McSegmented(listOf("在家 · Wi-Fi 直连", "出门 · 中转"), selected = 0, enabled = false)
            McCopyField(ADDR_LAN, enabled = false)
        }
        McHint("地址和口令不变，电脑恢复后外部 AI 不用重新填。")
    }
}

@Composable
private fun ErrorsMock() {
    val p = ArkColors.current
    McPage("#96 · 其它状态：电脑版本不支持 / 中转不通 / 口令被拒", "MCP 控制") {
        McBanner(Icons.Rounded.SystemUpdate, p.amber, "电脑端还不支持 MCP 控制", "电脑上的 BotArk 版本较旧。更新电脑端后，这里自动出现开关。", action = "怎么更新")
        McBanner(Icons.Rounded.CloudOff, p.amber, "出门地址暂时不能用", "中转没连上，只能在同一 Wi-Fi 或 Tailscale 下用直连地址。")
        McBanner(Icons.Rounded.Key, p.rose, "有 AI 用旧口令连了 3 次被拒", "最近一次 12:05。如果是你自己的 AI，请重新复制口令；不认识就换新口令。", action = "换新口令")
        McBanner(Icons.Rounded.ErrorOutline, p.rose, "发送失败：Gemini 研究员未登录", "Claude 发的消息没送出，已告诉它原因。登录要在电脑上做。")
        Text("以上四种情况各自单独出现，这里放在一起看", fontSize = 11.sp, fontFamily = ArkMonoFamily, color = p.textTertiary, modifier = Modifier.align(Alignment.CenterHorizontally))
    }
}
