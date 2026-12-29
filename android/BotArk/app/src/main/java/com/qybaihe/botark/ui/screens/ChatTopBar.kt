package com.qybaihe.botark.ui.screens

import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.text.BasicTextField
import androidx.compose.foundation.text.KeyboardActions
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.rounded.KeyboardArrowLeft
import androidx.compose.material.icons.rounded.Close
import androidx.compose.material.icons.rounded.EditNote
import androidx.compose.material.icons.rounded.History
import androidx.compose.material.icons.rounded.IosShare
import androidx.compose.material.icons.rounded.KeyboardArrowDown
import androidx.compose.material.icons.rounded.KeyboardArrowUp
import androidx.compose.material.icons.rounded.MoreHoriz
import androidx.compose.material.icons.rounded.Search
import androidx.compose.material3.DropdownMenu
import androidx.compose.material3.DropdownMenuItem
import androidx.compose.material3.Icon
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.focus.FocusRequester
import androidx.compose.ui.focus.focusRequester
import androidx.compose.ui.graphics.SolidColor
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.ImeAction
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.qybaihe.botark.model.ConnectionStatus
import com.qybaihe.botark.model.SyncedBot
import com.qybaihe.botark.tr
import com.qybaihe.botark.ui.components.PlatformIcon
import com.qybaihe.botark.ui.theme.ArkColors
import com.qybaihe.botark.ui.theme.ArkMonoFamily
import com.qybaihe.botark.ui.theme.ArkSansFamily
import com.qybaihe.botark.ui.theme.LivingPulseDot
import com.qybaihe.botark.ui.theme.dotColor

/** 34dp round header button (docs/goxf-design.md). */
@Composable
internal fun ChatRoundButton(icon: ImageVector, desc: String, onClick: () -> Unit, enabled: Boolean = true, active: Boolean = false, size: Dp = 34.dp) {
    val p = ArkColors.current
    Box(
        contentAlignment = Alignment.Center,
        modifier = Modifier.size(size).clip(CircleShape)
            .background(if (active) p.accent.copy(alpha = 0.14f) else p.surface)
            .border(0.8.dp, p.hairline, CircleShape)
            .clickable(enabled = enabled, onClick = onClick)
    ) {
        Icon(icon, desc, tint = when { active -> p.accent; enabled -> p.textPrimary; else -> p.textTertiary }, modifier = Modifier.size(size * 0.55f))
    }
}

/** Chat header (moved out of ChatScreen.kt for #93): back, bot, 新对话, #93 搜索 and 更多 → 导出会话. */
@Composable
internal fun ChatTopBar(
    bot: SyncedBot,
    status: ConnectionStatus,
    transportLabel: String,
    canSend: Boolean,
    onBack: () -> Unit,
    onNewSession: () -> Unit,
    onSearch: () -> Unit,
    onExport: () -> Unit,
    /** #94: current session title under the name; tap it or the clock to open past sessions (null: desktop too old). */
    sessionTitle: String? = null,
    onOpenSessions: (() -> Unit)? = null,
    /**
     * Upstream #311 desktop transcript export (format "md"/"json", copyOnly = 复制为 Markdown), shown in 更多
     * under GOXF's own 导出会话; null hides it (standalone / direct bots).
     */
    onDesktopExport: ((format: String, copyOnly: Boolean) -> Unit)? = null,
    desktopExportEnabled: Boolean = false,
    desktopExportBusy: Boolean = false
) {
    val palette = ArkColors.current
    var moreOpen by remember { mutableStateOf(false) }
    Row(verticalAlignment = Alignment.CenterVertically, modifier = Modifier.fillMaxWidth().padding(horizontal = 14.dp, vertical = 9.dp)) {
        ChatRoundButton(Icons.AutoMirrored.Rounded.KeyboardArrowLeft, "返回", onBack)
        Spacer(Modifier.width(10.dp))
        PlatformIcon(platform = bot.platformId, size = 22.dp)
        Spacer(Modifier.width(8.dp))
        Column(modifier = Modifier.weight(1f).then(if (onOpenSessions != null) Modifier.clickable(onClick = onOpenSessions) else Modifier)) {
            Text(
                text = bot.name, fontSize = 14.5.sp, fontFamily = ArkSansFamily, fontWeight = FontWeight.SemiBold,
                color = palette.textPrimary, maxLines = 1, overflow = TextOverflow.Ellipsis
            )
            Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(3.dp)) {
                LivingPulseDot(
                    color = status.dotColor(), size = 5.5.dp,
                    animated = status == ConnectionStatus.ONLINE || status == ConnectionStatus.BUSY || status == ConnectionStatus.ATTENTION
                )
                if (onOpenSessions != null) {
                    Text(
                        text = sessionTitle ?: "当前会话", fontSize = 11.sp, fontFamily = ArkSansFamily, color = palette.textSecondary,
                        maxLines = 1, overflow = TextOverflow.Ellipsis, modifier = Modifier.weight(1f, fill = false)
                    )
                    Icon(Icons.Rounded.KeyboardArrowDown, "切换会话", tint = palette.textSecondary, modifier = Modifier.size(14.dp))
                } else {
                    Text(text = transportLabel, fontSize = 10.5.sp, color = palette.textSecondary)
                }
            }
        }
        if (onOpenSessions != null) {
            ChatRoundButton(Icons.Rounded.History, "历史会话", onOpenSessions)
            Spacer(Modifier.width(8.dp))
        } else if (bot.platformId.supportsQuickNewSession) {
            ChatRoundButton(Icons.Rounded.EditNote, "新对话", onNewSession, enabled = canSend)
            Spacer(Modifier.width(8.dp))
        }
        ChatRoundButton(Icons.Rounded.Search, "搜索", onSearch)
        Spacer(Modifier.width(8.dp))
        Box {
            ChatRoundButton(Icons.Rounded.MoreHoriz, "更多", { moreOpen = true }, active = moreOpen)
            DropdownMenu(expanded = moreOpen, onDismissRequest = { moreOpen = false }, containerColor = palette.surface) {
                DropdownMenuItem(
                    text = { Text("导出会话", fontSize = 14.sp, fontFamily = ArkSansFamily, color = palette.textPrimary) },
                    leadingIcon = { Icon(Icons.Rounded.IosShare, null, tint = palette.textSecondary, modifier = Modifier.size(18.dp)) },
                    onClick = { moreOpen = false; onExport() }
                )
                if (onDesktopExport != null) {
                    listOf(
                        Triple(tr("导出 Markdown…"), "md", false),
                        Triple(tr("导出 JSON…"), "json", false),
                        Triple(tr("复制为 Markdown"), "md", true)
                    ).forEach { (label, format, copyOnly) ->
                        DropdownMenuItem(
                            text = { Text(label, fontSize = 14.sp, fontFamily = ArkSansFamily, color = if (desktopExportEnabled && !desktopExportBusy) palette.textPrimary else palette.textTertiary) },
                            enabled = desktopExportEnabled && !desktopExportBusy,
                            onClick = { moreOpen = false; onDesktopExport(format, copyOnly) }
                        )
                    }
                }
            }
        }
    }
}

/** #93 header in search mode (mock p93-5): field, i/N, 清空, 上一个, 下一个, 取消. Accent only, never yellow. */
@Composable
internal fun ChatSearchBar(
    query: String,
    onQueryChange: (String) -> Unit,
    current: Int,
    total: Int,
    onPrev: () -> Unit,
    onNext: () -> Unit,
    onCancel: () -> Unit
) {
    val p = ArkColors.current
    val focus = remember { FocusRequester() }
    LaunchedEffect(Unit) { runCatching { focus.requestFocus() } }
    Row(
        verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(8.dp),
        modifier = Modifier.fillMaxWidth().padding(horizontal = 14.dp, vertical = 9.dp)
    ) {
        Row(
            verticalAlignment = Alignment.CenterVertically,
            modifier = Modifier.weight(1f).height(36.dp).clip(CircleShape).background(p.surface)
                .border(1.dp, p.accent.copy(alpha = 0.55f), CircleShape).padding(start = 12.dp, end = 6.dp)
        ) {
            Icon(Icons.Rounded.Search, null, tint = p.textSecondary, modifier = Modifier.size(18.dp))
            Spacer(Modifier.width(6.dp))
            Box(Modifier.weight(1f)) {
                if (query.isEmpty()) Text("搜索这段对话", fontSize = 14.sp, fontFamily = ArkSansFamily, color = p.textTertiary, maxLines = 1)
                BasicTextField(
                    value = query, onValueChange = onQueryChange, singleLine = true,
                    textStyle = TextStyle(fontSize = 14.sp, fontFamily = ArkSansFamily, color = p.textPrimary),
                    cursorBrush = SolidColor(p.accent),
                    keyboardOptions = KeyboardOptions(imeAction = ImeAction.Search),
                    keyboardActions = KeyboardActions(onSearch = { onNext() }),
                    modifier = Modifier.fillMaxWidth().focusRequester(focus)
                )
            }
            if (query.isNotEmpty()) {
                Text(if (total == 0) "0/0" else "${current + 1}/$total", fontSize = 12.sp, fontFamily = ArkMonoFamily, color = p.textSecondary, maxLines = 1)
                Spacer(Modifier.width(6.dp))
                Box(
                    contentAlignment = Alignment.Center,
                    modifier = Modifier.size(24.dp).clip(CircleShape).clickable { onQueryChange("") }
                ) { Icon(Icons.Rounded.Close, "清空", tint = p.textSecondary, modifier = Modifier.size(16.dp)) }
            }
        }
        ChatRoundButton(Icons.Rounded.KeyboardArrowUp, "上一个", onPrev, enabled = total > 0)
        ChatRoundButton(Icons.Rounded.KeyboardArrowDown, "下一个", onNext, enabled = total > 0)
        Text(
            "取消", fontSize = 13.sp, fontWeight = FontWeight.Medium, fontFamily = ArkSansFamily, color = p.accent, maxLines = 1,
            modifier = Modifier.clip(CircleShape).clickable(onClick = onCancel).padding(horizontal = 2.dp, vertical = 6.dp)
        )
    }
}
