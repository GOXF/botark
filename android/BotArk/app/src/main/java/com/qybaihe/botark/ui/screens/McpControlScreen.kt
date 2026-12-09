package com.qybaihe.botark.ui.screens

import androidx.activity.compose.BackHandler
import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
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
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.rounded.KeyboardArrowLeft
import androidx.compose.material.icons.rounded.CloudOff
import androidx.compose.material.icons.rounded.ErrorOutline
import androidx.compose.material.icons.rounded.Hub
import androidx.compose.material.icons.rounded.Key
import androidx.compose.material.icons.rounded.SmartToy
import androidx.compose.material.icons.rounded.SystemUpdate
import androidx.compose.material.icons.rounded.WifiOff
import androidx.compose.material3.Icon
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.platform.LocalClipboardManager
import androidx.compose.ui.text.AnnotatedString
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.qybaihe.botark.model.McpPhoneRules
import com.qybaihe.botark.model.McpState
import com.qybaihe.botark.model.mcpClock
import com.qybaihe.botark.ui.theme.ArkColors
import com.qybaihe.botark.ui.theme.ArkSansFamily
import com.qybaihe.botark.viewmodel.BotArkUiState
import com.qybaihe.botark.viewmodel.BotArkViewModel
import com.qybaihe.botark.viewmodel.McpUi

/** What the phone may do on the MCP page; the desktop re-checks every change (phone may only lower). */
data class McpActions(
    val onBack: () -> Unit = {},
    val onReconnect: () -> Unit = {},
    val onTurnOff: () -> Unit = {},
    val onReadOnly: () -> Unit = {},
    val onAskEachOn: () -> Unit = {},
    val onRotate: () -> Unit = {},
    val onDisconnect: (String) -> Unit = {},
    val onCopyToken: ((String) -> Unit) -> Unit = {}
)

private const val ON_DESKTOP = "在电脑上开启"

/** #96 「同步」→「MCP 控制」 (mock p96-2/3/6/7). */
@Composable
fun McpControlScreen(ui: McpUi, connected: Boolean, supportsMcp: Boolean, desktopName: String, actions: McpActions, initialScroll: Int = 0) {
    val p = ArkColors.current
    val clipboard = LocalClipboardManager.current
    val mcp = ui.state
    Column(Modifier.fillMaxSize().background(p.canvas)) {
        Row(verticalAlignment = Alignment.CenterVertically, modifier = Modifier.fillMaxWidth().padding(horizontal = 14.dp, vertical = 9.dp)) {
            Box(Modifier.size(34.dp).clip(CircleShape).background(p.surface).clickable(onClick = actions.onBack), contentAlignment = Alignment.Center) {
                Icon(Icons.AutoMirrored.Rounded.KeyboardArrowLeft, "返回", tint = p.textPrimary, modifier = Modifier.size(19.dp))
            }
            Spacer(Modifier.width(10.dp))
            Text("MCP 控制", fontSize = 17.sp, fontWeight = FontWeight.SemiBold, fontFamily = ArkSansFamily, color = p.textPrimary)
        }
        Column(
            verticalArrangement = Arrangement.spacedBy(12.dp),
            modifier = Modifier.fillMaxWidth().verticalScroll(rememberScrollState(initialScroll)).padding(start = 16.dp, end = 16.dp, top = 4.dp, bottom = 96.dp)
        ) {
            when {
                !connected -> OfflineBody(mcp, actions)
                (!supportsMcp && mcp == null) || ui.unsupported -> MxBanner(Icons.Rounded.SystemUpdate, p.amber, "电脑端还不支持 MCP 控制", "电脑上的 BotArk 版本较旧。更新电脑端后，这里自动出现开关。")
                mcp == null -> MxHint("正在读取电脑上的 MCP 设置…")
                else -> LiveBody(mcp, desktopName, actions) { clipboard.setText(AnnotatedString(it)) }
            }
            ui.error?.let { MxHint(it, p.rose) }
        }
    }
}

@Composable
private fun OfflineBody(mcp: McpState?, actions: McpActions) {
    val p = ArkColors.current
    MxBanner(Icons.Rounded.WifiOff, p.textSecondary, "电脑离线", "MCP 服务跑在电脑上，电脑开机并打开 BotArk 后自动恢复。", action = "重连", onAction = actions.onReconnect)
    MxCard(dim = true) {
        MxSwitchRow("允许外部 AI 连接", "电脑在线时才能改", on = mcp?.settings?.enabled == true, enabled = false)
        MxDot(p.textTertiary, "已停止 · 等电脑上线")
    }
    mcp?.directAddress?.let {
        MxSection("地址")
        MxCard(dim = true) { MxCopyField(it.url, enabled = false) }
    }
    MxHint("地址和口令不变，电脑恢复后外部 AI 不用重新填。")
}

@Composable
private fun LiveBody(mcp: McpState, desktopName: String, actions: McpActions, copy: (String) -> Unit) {
    val p = ArkColors.current
    val s = mcp.settings
    if (!mcp.relayOk) MxBanner(Icons.Rounded.CloudOff, p.amber, "出门地址暂时不能用", "中转没连上，只能在同一 Wi-Fi 或 Tailscale 下用直连地址。")
    mcp.staleToken?.takeIf { it.count > 0 }?.let {
        MxBanner(Icons.Rounded.Key, p.rose, "有 AI 用旧口令连了 ${it.count} 次被拒",
            "最近一次 ${mcpClock(it.lastAt)}。如果是你自己的 AI，请重新复制口令；不认识就换新口令。", action = "换新口令", onAction = actions.onRotate)
    }
    mcp.lastFailure?.takeIf { System.currentTimeMillis() - it.at < 30 * 60_000 }?.let {
        MxBanner(Icons.Rounded.ErrorOutline, p.rose, "发送失败：${it.botName}", "${it.client} 发的消息没送出：${it.reason}。已告诉它原因。")
    }
    MxCard {
        MxSwitchRow(
            "允许外部 AI 连接", "服务在电脑上跑，这里改了电脑跟着改", on = s.enabled,
            locked = if (McpPhoneRules.canToggleEnabled(s)) null else ON_DESKTOP, onToggle = actions.onTurnOff
        )
        MxDot(if (s.enabled) p.emerald else p.textTertiary, if (s.enabled) "运行中 · 电脑 $desktopName" else "已关闭 · 外部 AI 连不上")
    }
    if (!s.enabled) return
    var route by remember { mutableStateOf(0) }
    val address = (if (route == 1) mcp.relayAddress else mcp.directAddress) ?: mcp.addresses.firstOrNull()
    MxSection("地址")
    MxCard {
        if (mcp.relayAddress != null) MxSegmented(listOf("在家 · Wi-Fi 直连", "出门 · 中转"), selected = route, onPick = { route = it })
        if (address != null) MxCopyField(address.url) { copy(address.url) } else MxHint("电脑上的手机同步没开，暂时没有地址。")
        if (route == 0) mcp.relayAddress?.let { MxHint("出门时用中转地址：${it.url}") }
    }
    MxSection("口令")
    MxCard {
        Row(verticalAlignment = Alignment.CenterVertically) {
            Box(Modifier.weight(1f)) { MxCopyField("••••••••••••  ${mcp.tokenTail}") { actions.onCopyToken(copy) } }
            Spacer(Modifier.width(8.dp))
            MxPill("换新", onClick = actions.onRotate)
        }
        MxHint("与手机配对口令分开。换新后，已连上的 AI 要重新填。")
    }
    if (address != null) {
        MxPill("复制地址和口令（一起）", Modifier.fillMaxWidth(), primary = true) { actions.onCopyToken { t -> copy("地址：${address.url}\n口令：$t") } }
    }
    MxSection("权限")
    MxCard {
        MxSegmented(listOf("只读", "可发消息"), selected = if (s.canSend) 1 else 0, lockedIndex = if (McpPhoneRules.canPickSend(s)) -1 else 1,
            onPick = { if (it == 0) actions.onReadOnly() })
        if (!s.canSend) MxHint("「可发消息」$ON_DESKTOP", p.textTertiary)
        MxHint("只读：看 Bot、看会话、读消息。\n可发消息：另外能发消息、再发一次、撤回。")
        if (s.canSend) {
            MxSwitchRow("每条先问我", "发之前在手机上弹出确认", on = s.askEach,
                locked = if (McpPhoneRules.canToggleAskEach(s)) null else "关闭要在电脑上做", onToggle = actions.onAskEachOn)
        }
    }
    if (mcp.clients.isNotEmpty()) {
        MxSection("正在用的 AI")
        MxCard {
            mcp.clients.forEachIndexed { i, c ->
                MxRow(Icons.Rounded.SmartToy, if (i == 0) p.accent else p.textSecondary, c.name, "最近 ${mcpClock(c.lastSeenAt)}",
                    trailing = { MxPill("断开") { actions.onDisconnect(c.id) } })
            }
        }
    }
    if (mcp.log.isNotEmpty()) {
        MxSection("最近操作")
        MxCard {
            mcp.log.take(10).forEach { l ->
                MxLogRow(mcpClock(l.at), "${l.client} ${l.text}", l.tag, if (l.tone == "err") p.rose else p.emerald)
            }
        }
    }
}

/** 「同步」页电脑卡片下面的「MCP 控制」一行 (p96-1). */
@Composable
fun McpEntry(ui: McpUi, supportsMcp: Boolean, onOpen: () -> Unit) {
    val p = ArkColors.current
    val s = ui.state?.settings
    val sub = when {
        (!supportsMcp && ui.state == null) || ui.unsupported -> "电脑端版本较旧，更新后可用"
        s == null -> "看地址、口令和权限"
        !s.enabled -> "已关闭 · $ON_DESKTOP"
        else -> "已开 · ${if (s.canSend) "可发消息" else "只读"}" + (ui.state?.clients?.firstOrNull()?.let { " · ${it.name} 在用" } ?: "")
    }
    Column(verticalArrangement = Arrangement.spacedBy(7.dp)) {
        MxSection("MCP 控制")
        MxCard { MxRow(Icons.Rounded.Hub, p.accent, "让手机上的 AI 遥控电脑", sub, onClick = onOpen) }
        MxHint("在 Claude、Hark 等支持 MCP 的 App 里填地址和口令，它就能看 Bot、读消息；给了权限还能替你发消息。")
    }
}

/** Wires the page to the view model; Back returns to 「同步」. */
@Composable
fun McpRoute(viewModel: BotArkViewModel, state: BotArkUiState, ui: McpUi, onBack: () -> Unit) {
    BackHandler(onBack = onBack)
    val c = viewModel.mcp
    McpControlScreen(
        ui = ui, connected = state.connectionState.isBridgeConnected, supportsMcp = state.snapshot.supportsMcp,
        desktopName = state.pairedDesktop?.hostName.orEmpty(),
        actions = McpActions(
            onBack = onBack, onReconnect = { viewModel.reconnectDesktop() }, onTurnOff = c::turnOff, onReadOnly = c::setReadOnly,
            onAskEachOn = c::askEachOn, onRotate = c::rotate, onDisconnect = c::disconnect, onCopyToken = c::copyToken
        )
    )
}
