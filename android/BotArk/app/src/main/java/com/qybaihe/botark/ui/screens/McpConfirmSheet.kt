package com.qybaihe.botark.ui.screens

import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.interaction.MutableInteractionSource
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.BoxScope
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.rounded.CheckBox
import androidx.compose.material.icons.rounded.CheckBoxOutlineBlank
import androidx.compose.material.icons.rounded.SmartToy
import androidx.compose.material3.Icon
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableLongStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.qybaihe.botark.model.McpPending
import com.qybaihe.botark.ui.theme.ArkColors
import com.qybaihe.botark.ui.theme.ArkSansFamily
import kotlinx.coroutines.delay

/**
 * #96 (mock p96-4): an external AI wants to send; the bottom card says to whom and what.
 * 允许 / 拒绝 / 「这个会话 30 分钟内不再问」; the desktop denies by itself after ~2 min and can answer too
 * (first answer wins there). Drawn inside the app's root Box, so it sits over whatever screen is open.
 */
@Composable
fun BoxScope.McpConfirmOverlay(pending: McpPending?, now: () -> Long = System::currentTimeMillis, onDecide: (id: String, allow: Boolean, quiet: Boolean) -> Unit) {
    if (pending == null) return
    val p = ArkColors.current
    var quiet by remember(pending.id) { mutableStateOf(false) }
    var clock by remember(pending.id) { mutableLongStateOf(now()) }
    LaunchedEffect(pending.id) {
        while (true) {
            delay(1_000)
            clock = now()
        }
    }
    val left = ((pending.expiresAt.toLong() - clock) / 1000).coerceAtLeast(0)
    Box(Modifier.fillMaxSize().background(Color.Black.copy(alpha = 0.40f)).clickable(interactionSource = remember { MutableInteractionSource() }, indication = null) {})
    Column(
        verticalArrangement = Arrangement.spacedBy(12.dp),
        modifier = Modifier.align(Alignment.BottomCenter).fillMaxWidth()
            .clip(RoundedCornerShape(topStart = 24.dp, topEnd = 24.dp)).background(p.surface)
            .padding(start = 18.dp, end = 18.dp, top = 8.dp, bottom = 18.dp)
    ) {
        Box(Modifier.align(Alignment.CenterHorizontally).size(width = 36.dp, height = 4.dp).clip(CircleShape).background(p.hairline))
        Row(verticalAlignment = Alignment.CenterVertically) {
            MxIconBadge(Icons.Rounded.SmartToy, p.amber)
            Spacer(Modifier.width(10.dp))
            Column(Modifier.weight(1f)) {
                Text("${pending.client} ${pending.action}", fontSize = 15.sp, fontWeight = FontWeight.SemiBold, fontFamily = ArkSansFamily, color = p.textPrimary)
                Text("发给 ${pending.botName}" + (pending.sessionTitle?.let { " · $it" } ?: ""), fontSize = 12.sp, fontFamily = ArkSansFamily, color = p.textSecondary)
            }
        }
        Text(
            pending.text, fontSize = 14.sp, lineHeight = 20.sp, fontFamily = ArkSansFamily, color = p.textPrimary,
            modifier = Modifier.fillMaxWidth().heightIn(max = 180.dp).clip(RoundedCornerShape(12.dp)).background(p.subtleFill)
                .verticalScroll(rememberScrollState()).padding(12.dp)
        )
        Row(verticalAlignment = Alignment.CenterVertically, modifier = Modifier.clickable { quiet = !quiet }) {
            Icon(if (quiet) Icons.Rounded.CheckBox else Icons.Rounded.CheckBoxOutlineBlank, null, tint = if (quiet) p.accent else p.textTertiary, modifier = Modifier.size(20.dp))
            Spacer(Modifier.width(8.dp))
            Text("这个会话 30 分钟内不再问", fontSize = 13.sp, fontFamily = ArkSansFamily, color = p.textPrimary)
        }
        Row(horizontalArrangement = Arrangement.spacedBy(10.dp)) {
            MxPill("拒绝", Modifier.weight(1f)) { onDecide(pending.id, false, false) }
            MxPill("允许发送", Modifier.weight(1f), primary = true) { onDecide(pending.id, true, quiet) }
        }
        Text(
            "${left / 60}:${"%02d".format(left % 60)} 后自动拒绝 · 电脑上也能点", fontSize = 12.sp, fontFamily = ArkSansFamily, color = p.textTertiary,
            modifier = Modifier.align(Alignment.CenterHorizontally)
        )
    }
}
