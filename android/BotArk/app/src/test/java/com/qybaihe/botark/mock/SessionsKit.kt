package com.qybaihe.botark.mock

import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ColumnScope
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.rounded.KeyboardArrowLeft
import androidx.compose.material.icons.rounded.Check
import androidx.compose.material.icons.rounded.History
import androidx.compose.material.icons.rounded.KeyboardArrowDown
import androidx.compose.material.icons.rounded.MoreHoriz
import androidx.compose.material.icons.rounded.Search
import androidx.compose.material3.Icon
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.qybaihe.botark.model.PlatformId
import com.qybaihe.botark.ui.components.PlatformIcon
import com.qybaihe.botark.ui.theme.ArkColors
import com.qybaihe.botark.ui.theme.ArkSansFamily

/**
 * Test-only building blocks for the #94 mocks (past sessions + option buttons + interactive cards).
 * Reuses ReadingKit (#93) and MsgActionsKit (#92). Sizes and colours follow docs/goxf-design.md tokens.
 */

/** Top bar with the session entry: name, then the current session title + chevron (tap = open switcher), plus a history button. */
@Composable
internal fun SsTopBar(session: String = "周报第 48 周", historyActive: Boolean = false) {
    val p = ArkColors.current
    Row(verticalAlignment = Alignment.CenterVertically, modifier = Modifier.fillMaxWidth().padding(horizontal = 14.dp, vertical = 9.dp)) {
        RdRoundButton(Icons.AutoMirrored.Rounded.KeyboardArrowLeft, "返回")
        Spacer(Modifier.width(10.dp))
        PlatformIcon(platform = PlatformId.GEMINI, size = 22.dp)
        Spacer(Modifier.width(8.dp))
        Column(Modifier.weight(1f)) {
            Text("Gemini 研究员", fontSize = 14.sp, fontWeight = FontWeight.SemiBold, fontFamily = ArkSansFamily, color = p.textPrimary, maxLines = 1)
            Row(verticalAlignment = Alignment.CenterVertically) {
                Box(Modifier.size(6.dp).clip(CircleShape).background(p.emerald))
                Spacer(Modifier.width(4.dp))
                Text(session, fontSize = 11.sp, fontFamily = ArkSansFamily, color = p.textSecondary, maxLines = 1, overflow = TextOverflow.Ellipsis, modifier = Modifier.weight(1f, fill = false))
                Icon(Icons.Rounded.KeyboardArrowDown, null, tint = p.textSecondary, modifier = Modifier.size(14.dp))
            }
        }
        RdRoundButton(Icons.Rounded.History, "历史会话", active = historyActive)
        Spacer(Modifier.width(8.dp))
        RdRoundButton(Icons.Rounded.Search, "搜索")
        Spacer(Modifier.width(8.dp))
        RdRoundButton(Icons.Rounded.MoreHoriz, "更多")
    }
}

/** One row of the session switcher. */
@Composable
internal fun SsSessionRow(title: String, preview: String, time: String, current: Boolean = false, onPhoneOnly: String? = null, last: Boolean = false) {
    val p = ArkColors.current
    Column {
        Row(
            verticalAlignment = Alignment.CenterVertically,
            modifier = Modifier.fillMaxWidth().clip(RoundedCornerShape(MaRadiusXl))
                .background(if (current) p.accent.copy(alpha = 0.10f) else Color.Transparent)
                .padding(horizontal = 12.dp, vertical = 10.dp)
        ) {
            Column(Modifier.weight(1f)) {
                Row(verticalAlignment = Alignment.CenterVertically) {
                    Row(Modifier.weight(1f), verticalAlignment = Alignment.CenterVertically) {
                        Text(title, fontSize = 15.sp, fontWeight = FontWeight.SemiBold, fontFamily = ArkSansFamily, color = p.textPrimary, maxLines = 1, overflow = TextOverflow.Ellipsis, modifier = Modifier.weight(1f, fill = false))
                        if (current) { Spacer(Modifier.width(6.dp)); SsTag("当前", p.accent) }
                    }
                    Spacer(Modifier.width(8.dp))
                    Text(time, fontSize = 12.sp, fontFamily = ArkSansFamily, color = p.textTertiary, maxLines = 1)
                }
                Spacer(Modifier.height(2.dp))
                Text(preview, fontSize = 13.sp, fontFamily = ArkSansFamily, color = p.textSecondary, maxLines = 1, overflow = TextOverflow.Ellipsis)
                if (onPhoneOnly != null) {
                    Spacer(Modifier.height(2.dp))
                    Text(onPhoneOnly, fontSize = 11.sp, fontFamily = ArkSansFamily, color = p.textTertiary, maxLines = 1)
                }
            }
            if (current) { Spacer(Modifier.width(8.dp)); Icon(Icons.Rounded.Check, null, tint = p.accent, modifier = Modifier.size(18.dp)) }
        }
        if (!last) Box(Modifier.padding(horizontal = 12.dp).fillMaxWidth().height(0.8.dp).background(p.hairline))
    }
}

@Composable
internal fun SsTag(text: String, color: Color) {
    Text(
        text, fontSize = 11.sp, fontWeight = FontWeight.Medium, fontFamily = ArkSansFamily, color = color, maxLines = 1,
        modifier = Modifier.clip(CircleShape).background(color.copy(alpha = 0.12f)).padding(horizontal = 7.dp, vertical = 1.dp)
    )
}

@Composable
internal fun SsGroupLabel(text: String) {
    val p = ArkColors.current
    Text(text, fontSize = 12.sp, fontWeight = FontWeight.Medium, fontFamily = ArkSansFamily, color = p.textTertiary, modifier = Modifier.padding(start = 12.dp, top = 10.dp, bottom = 4.dp))
}

/** Option button states: idle (tappable), chosen (filled + check), other (disabled after a choice), sending. */
enum class OptState { IDLE, CHOSEN, OTHER, SENDING }

@Composable
internal fun SsOption(label: String, state: OptState) {
    val p = ArkColors.current
    val shape = RoundedCornerShape(MaRadiusXl)
    val bg = when (state) { OptState.CHOSEN -> p.ink; OptState.SENDING -> p.subtleFill; else -> p.canvas }
    val fg = when (state) { OptState.CHOSEN -> p.onInk; OptState.OTHER -> p.textTertiary; else -> p.textPrimary }
    Row(
        verticalAlignment = Alignment.CenterVertically,
        modifier = Modifier.fillMaxWidth().clip(shape).background(bg)
            .then(if (state == OptState.CHOSEN) Modifier else Modifier.border(0.8.dp, p.hairline, shape))
            .padding(horizontal = 12.dp, vertical = 10.dp)
    ) {
        Text(label, fontSize = 14.sp, lineHeight = 20.sp, fontFamily = ArkSansFamily, color = fg, modifier = Modifier.weight(1f))
        when (state) {
            OptState.CHOSEN -> Icon(Icons.Rounded.Check, null, tint = p.onInk, modifier = Modifier.size(18.dp))
            OptState.SENDING -> Text("发送中…", fontSize = 12.sp, fontFamily = ArkSansFamily, color = p.textSecondary)
            else -> {}
        }
    }
}

/** Small status line under a widget: icon dot + text. */
@Composable
internal fun SsStatus(text: String, color: Color) {
    val p = ArkColors.current
    Row(verticalAlignment = Alignment.CenterVertically) {
        Box(Modifier.size(6.dp).clip(CircleShape).background(color))
        Spacer(Modifier.width(6.dp))
        Text(text, fontSize = 12.sp, fontFamily = ArkSansFamily, color = p.textSecondary, maxLines = 1, overflow = TextOverflow.Ellipsis)
    }
}

/** Card shell for interactive cards (approval / progress): icon tile, title, subtitle, body. */
@Composable
internal fun SsCard(icon: ImageVector, tint: Color, title: String, subtitle: String, body: @Composable ColumnScope.() -> Unit) {
    val p = ArkColors.current
    val shape = RoundedCornerShape(MaRadius2xl)
    Column(
        verticalArrangement = Arrangement.spacedBy(10.dp),
        modifier = Modifier.width(314.dp).clip(shape).background(p.surface).border(0.8.dp, p.hairline, shape).padding(12.dp)
    ) {
        Row(verticalAlignment = Alignment.CenterVertically) {
            Box(Modifier.size(36.dp).clip(RoundedCornerShape(MaRadiusLg)).background(tint.copy(alpha = 0.14f)), contentAlignment = Alignment.Center) {
                Icon(icon, null, tint = tint, modifier = Modifier.size(20.dp))
            }
            Spacer(Modifier.width(10.dp))
            Column(Modifier.weight(1f)) {
                Text(title, fontSize = 14.sp, fontWeight = FontWeight.SemiBold, fontFamily = ArkSansFamily, color = p.textPrimary, maxLines = 2)
                Text(subtitle, fontSize = 12.sp, fontFamily = ArkSansFamily, color = p.textSecondary, maxLines = 1, overflow = TextOverflow.Ellipsis)
            }
        }
        body()
    }
}

/** Pill button inside a card; primary = ink fill. */
@Composable
internal fun SsPill(label: String, primary: Boolean = false, enabled: Boolean = true, modifier: Modifier = Modifier) {
    val p = ArkColors.current
    val bg = if (primary) p.ink else p.canvas
    val fg = when { !enabled -> p.textTertiary; primary -> p.onInk; else -> p.textPrimary }
    Box(
        contentAlignment = Alignment.Center,
        modifier = modifier.clip(CircleShape).background(if (enabled) bg else p.subtleFill)
            .then(if (primary && enabled) Modifier else Modifier.border(0.8.dp, p.hairline, CircleShape))
            .padding(horizontal = 14.dp, vertical = 8.dp)
    ) { Text(label, fontSize = 13.sp, fontWeight = FontWeight.Medium, fontFamily = ArkSansFamily, color = fg, maxLines = 1) }
}

/** Thin progress bar. */
@Composable
internal fun SsProgress(fraction: Float) {
    val p = ArkColors.current
    Box(Modifier.fillMaxWidth().height(4.dp).clip(CircleShape).background(p.subtleFill)) {
        Box(Modifier.fillMaxWidth(fraction).height(4.dp).clip(CircleShape).background(p.accent))
    }
}
