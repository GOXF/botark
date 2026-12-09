package com.qybaihe.botark.ui.screens

import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ColumnScope
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.rounded.KeyboardArrowRight
import androidx.compose.material.icons.rounded.ContentCopy
import androidx.compose.material.icons.rounded.Key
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
import com.qybaihe.botark.model.McpVia
import com.qybaihe.botark.model.mcpClock
import com.qybaihe.botark.ui.theme.ArkColors
import com.qybaihe.botark.ui.theme.ArkMonoFamily
import com.qybaihe.botark.ui.theme.ArkSansFamily

/**
 * #96 building blocks for MCP 控制 (approved mock p96-*, McpKit in the test set). Sizes follow
 * docs/goxf-design.md tiers (11/12/13/14/17); colours only from ArkColors.
 */

@Composable
internal fun MxSection(text: String) {
    val p = ArkColors.current
    Text(text, fontSize = 12.sp, fontWeight = FontWeight.Medium, fontFamily = ArkSansFamily, color = p.textSecondary, modifier = Modifier.padding(start = 4.dp, top = 4.dp))
}

@Composable
internal fun MxCard(dim: Boolean = false, content: @Composable ColumnScope.() -> Unit) {
    val p = ArkColors.current
    val shape = RoundedCornerShape(16.dp)
    Column(
        verticalArrangement = Arrangement.spacedBy(10.dp),
        modifier = Modifier.fillMaxWidth().clip(shape).background(if (dim) p.subtleFill else p.surface).border(0.8.dp, p.hairline, shape).padding(14.dp),
        content = content
    )
}

@Composable
internal fun MxHint(text: String, color: Color? = null) {
    val p = ArkColors.current
    Text(text, fontSize = 12.sp, lineHeight = 16.sp, fontFamily = ArkSansFamily, color = color ?: p.textSecondary)
}

@Composable
internal fun MxIconBadge(icon: ImageVector, tint: Color) {
    Box(Modifier.size(34.dp).clip(RoundedCornerShape(12.dp)).background(tint.copy(alpha = 0.12f)), contentAlignment = Alignment.Center) {
        Icon(icon, null, tint = tint, modifier = Modifier.size(19.dp))
    }
}

@Composable
internal fun MxRow(icon: ImageVector, tint: Color, title: String, sub: String, onClick: (() -> Unit)? = null, trailing: @Composable () -> Unit = { MxChevron() }) {
    val p = ArkColors.current
    Row(verticalAlignment = Alignment.CenterVertically, modifier = Modifier.fillMaxWidth().then(if (onClick != null) Modifier.clickable(onClick = onClick) else Modifier)) {
        MxIconBadge(icon, tint)
        Spacer(Modifier.width(12.dp))
        Column(Modifier.weight(1f)) {
            Text(title, fontSize = 14.sp, fontWeight = FontWeight.Medium, fontFamily = ArkSansFamily, color = p.textPrimary, maxLines = 1, overflow = TextOverflow.Ellipsis)
            Text(sub, fontSize = 12.sp, fontFamily = ArkSansFamily, color = p.textSecondary, maxLines = 2, overflow = TextOverflow.Ellipsis)
        }
        Spacer(Modifier.width(8.dp))
        trailing()
    }
}

@Composable
internal fun MxChevron() {
    Icon(Icons.AutoMirrored.Rounded.KeyboardArrowRight, null, tint = ArkColors.current.textTertiary, modifier = Modifier.size(20.dp))
}

/**
 * Switch: on-state green like the desktop SwitchPill; [enabled] = false is drawn flat and ignores taps.
 * [locked]: the phone may not flip it (e.g. 每条先问我 on) — keeps showing its state, faded, and ignores taps.
 */
@Composable
internal fun MxSwitch(on: Boolean, enabled: Boolean = true, locked: Boolean = false, onToggle: () -> Unit = {}) {
    val p = ArkColors.current
    val track = when { !enabled -> p.subtleFill; on && locked -> p.emerald.copy(alpha = 0.45f); on -> p.emerald; else -> p.hairline }
    Box(
        Modifier.size(42.dp, 24.dp).clip(CircleShape).background(track)
            .then(if (enabled && !locked) Modifier.clickable(onClick = onToggle) else Modifier).padding(2.dp)
    ) {
        Box(Modifier.align(if (on) Alignment.CenterEnd else Alignment.CenterStart).size(20.dp).clip(CircleShape).background(if (enabled) p.porcelain else p.surface))
    }
}

/** A switch row; when the phone may not make the change, [locked] explains where it can (e.g. 「在电脑上开启」). */
@Composable
internal fun MxSwitchRow(title: String, sub: String?, on: Boolean, enabled: Boolean = true, locked: String? = null, onToggle: () -> Unit = {}) {
    val p = ArkColors.current
    Row(verticalAlignment = Alignment.CenterVertically, modifier = Modifier.fillMaxWidth()) {
        Column(Modifier.weight(1f)) {
            Text(title, fontSize = 14.sp, fontWeight = FontWeight.Medium, fontFamily = ArkSansFamily, color = if (enabled) p.textPrimary else p.textTertiary)
            if (sub != null) Text(sub, fontSize = 12.sp, fontFamily = ArkSansFamily, color = p.textSecondary)
            if (locked != null) Text(locked, fontSize = 12.sp, fontFamily = ArkSansFamily, color = p.textTertiary)
        }
        Spacer(Modifier.width(10.dp))
        MxSwitch(on, enabled, locked = locked != null, onToggle = onToggle)
    }
}

/** Segmented control; [lockedIndex] is drawn disabled and labelled by [lockedLabel]. */
@Composable
internal fun MxSegmented(options: List<String>, selected: Int, enabled: Boolean = true, lockedIndex: Int = -1, onPick: (Int) -> Unit = {}) {
    val p = ArkColors.current
    Row(Modifier.fillMaxWidth().clip(CircleShape).background(p.subtleFill).padding(3.dp)) {
        options.forEachIndexed { i, o ->
            val on = i == selected
            val tappable = enabled && !on && i != lockedIndex
            Box(
                Modifier.weight(1f).clip(CircleShape).then(if (on) Modifier.background(p.surface).border(0.8.dp, p.hairline, CircleShape) else Modifier)
                    .then(if (tappable) Modifier.clickable { onPick(i) } else Modifier).padding(vertical = 7.dp),
                contentAlignment = Alignment.Center
            ) {
                Text(o, fontSize = 13.sp, fontWeight = if (on) FontWeight.Medium else FontWeight.Normal, fontFamily = ArkSansFamily,
                    color = when { !enabled || i == lockedIndex -> p.textTertiary; on -> p.textPrimary; else -> p.textSecondary }, maxLines = 1)
            }
        }
    }
}

@Composable
internal fun MxCopyField(value: String, enabled: Boolean = true, onCopy: () -> Unit = {}) {
    val p = ArkColors.current
    Row(
        verticalAlignment = Alignment.CenterVertically,
        modifier = Modifier.fillMaxWidth().clip(RoundedCornerShape(8.dp)).background(p.subtleFill).padding(start = 12.dp, end = 6.dp, top = 6.dp, bottom = 6.dp)
    ) {
        Text(value, fontSize = 12.sp, fontFamily = ArkMonoFamily, color = if (enabled) p.textPrimary else p.textTertiary, maxLines = 1, overflow = TextOverflow.Ellipsis, modifier = Modifier.weight(1f))
        Spacer(Modifier.width(6.dp))
        Box(
            Modifier.size(30.dp).clip(CircleShape).background(p.surface).border(0.8.dp, p.hairline, CircleShape)
                .then(if (enabled) Modifier.clickable(onClick = onCopy) else Modifier),
            contentAlignment = Alignment.Center
        ) {
            Icon(Icons.Rounded.ContentCopy, "复制", tint = if (enabled) p.textPrimary else p.textTertiary, modifier = Modifier.size(15.dp))
        }
    }
}

@Composable
internal fun MxPill(label: String, modifier: Modifier = Modifier, primary: Boolean = false, enabled: Boolean = true, onClick: () -> Unit = {}) {
    val p = ArkColors.current
    val bg = if (primary) p.ink else p.canvas
    val fg = when { !enabled -> p.textTertiary; primary -> p.onInk; else -> p.textPrimary }
    Box(
        contentAlignment = Alignment.Center,
        modifier = modifier.clip(CircleShape).background(if (enabled) bg else p.subtleFill)
            .then(if (primary && enabled) Modifier else Modifier.border(0.8.dp, p.hairline, CircleShape))
            .then(if (enabled) Modifier.clickable(onClick = onClick) else Modifier)
            .padding(horizontal = 14.dp, vertical = 8.dp)
    ) { Text(label, fontSize = 13.sp, fontWeight = FontWeight.Medium, fontFamily = ArkSansFamily, color = fg, maxLines = 1) }
}

@Composable
internal fun MxTag(text: String, color: Color) {
    Text(
        text, fontSize = 11.sp, fontWeight = FontWeight.Medium, fontFamily = ArkSansFamily, color = color, maxLines = 1,
        modifier = Modifier.clip(CircleShape).background(color.copy(alpha = 0.12f)).padding(horizontal = 7.dp, vertical = 1.dp)
    )
}

@Composable
internal fun MxBanner(icon: ImageVector, tint: Color, title: String, body: String, action: String? = null, onAction: () -> Unit = {}) {
    val p = ArkColors.current
    val shape = RoundedCornerShape(16.dp)
    Row(
        verticalAlignment = Alignment.Top,
        modifier = Modifier.fillMaxWidth().clip(shape).background(tint.copy(alpha = 0.10f)).border(0.8.dp, tint.copy(alpha = 0.25f), shape).padding(12.dp)
    ) {
        Icon(icon, null, tint = tint, modifier = Modifier.size(20.dp))
        Spacer(Modifier.width(10.dp))
        Column(Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(2.dp)) {
            Text(title, fontSize = 14.sp, fontWeight = FontWeight.Medium, fontFamily = ArkSansFamily, color = p.textPrimary)
            Text(body, fontSize = 12.sp, lineHeight = 16.sp, fontFamily = ArkSansFamily, color = p.textSecondary)
            if (action != null) {
                Spacer(Modifier.size(4.dp))
                MxPill(action, onClick = onAction)
            }
        }
    }
}

@Composable
internal fun MxLogRow(time: String, text: String, tag: String? = null, tagColor: Color? = null) {
    val p = ArkColors.current
    Row(verticalAlignment = Alignment.Top, modifier = Modifier.fillMaxWidth()) {
        Text(time, fontSize = 11.sp, fontFamily = ArkMonoFamily, color = p.textTertiary, modifier = Modifier.width(40.dp).padding(top = 2.dp))
        Text(text, fontSize = 13.sp, lineHeight = 18.sp, fontFamily = ArkSansFamily, color = p.textPrimary, modifier = Modifier.weight(1f))
        if (tag != null) {
            Spacer(Modifier.width(6.dp))
            MxTag(tag, tagColor ?: p.textSecondary)
        }
    }
}

@Composable
internal fun MxDot(color: Color, label: String) {
    Row(verticalAlignment = Alignment.CenterVertically) {
        Box(Modifier.size(7.dp).clip(CircleShape).background(color))
        Spacer(Modifier.width(5.dp))
        Text(label, fontSize = 12.sp, fontFamily = ArkSansFamily, color = ArkColors.current.textSecondary)
    }
}

/** 「经 Claude（MCP）· 你在手机上允许 · 12:21」 under a user bubble an external AI sent (p96-5). */
@Composable
internal fun McpViaLine(via: McpVia) {
    val p = ArkColors.current
    Row(verticalAlignment = Alignment.CenterVertically, modifier = Modifier.padding(top = 4.dp)) {
        Row(
            verticalAlignment = Alignment.CenterVertically,
            modifier = Modifier.clip(CircleShape).background(p.accent.copy(alpha = 0.12f)).padding(horizontal = 7.dp, vertical = 1.dp)
        ) {
            Icon(Icons.Rounded.Key, null, tint = p.accent, modifier = Modifier.size(11.dp))
            Spacer(Modifier.width(3.dp))
            Text("经 ${via.client}（MCP）", fontSize = 11.sp, fontWeight = FontWeight.Medium, fontFamily = ArkSansFamily, color = p.accent, maxLines = 1)
        }
        Spacer(Modifier.width(6.dp))
        Text("${via.approvedLabel} · ${mcpClock(via.at)}", fontSize = 11.sp, fontFamily = ArkSansFamily, color = p.textTertiary, maxLines = 1)
    }
}
