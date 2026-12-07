package com.qybaihe.botark.mock

import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ColumnScope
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
import androidx.compose.material.icons.automirrored.rounded.KeyboardArrowLeft
import androidx.compose.material.icons.automirrored.rounded.KeyboardArrowRight
import androidx.compose.material.icons.rounded.ContentCopy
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
import com.qybaihe.botark.ui.theme.ArkColors
import com.qybaihe.botark.ui.theme.ArkMonoFamily
import com.qybaihe.botark.ui.theme.ArkSansFamily

/**
 * Test-only building blocks for the #96 mocks (MCP control entry on the phone).
 * Sizes follow docs/goxf-design.md tiers (11/12/13/14/17); colours only from ArkColors.
 */

/** A settings-style page: mono caption, title row (optional back button), scrolling column. */
@Composable
internal fun McPage(caption: String, title: String, back: Boolean = true, trailing: @Composable () -> Unit = {}, content: @Composable ColumnScope.() -> Unit) {
    val p = ArkColors.current
    Column(Modifier.fillMaxSize().background(p.canvas)) {
        Text(caption, fontSize = 11.sp, fontFamily = ArkMonoFamily, color = p.textTertiary, modifier = Modifier.padding(start = 18.dp, top = 18.dp, end = 18.dp, bottom = 2.dp))
        Row(verticalAlignment = Alignment.CenterVertically, modifier = Modifier.fillMaxWidth().padding(horizontal = 14.dp, vertical = 9.dp)) {
            if (back) {
                RdRoundButton(Icons.AutoMirrored.Rounded.KeyboardArrowLeft, "返回")
                Spacer(Modifier.width(10.dp))
            } else Spacer(Modifier.width(4.dp))
            Text(title, fontSize = 17.sp, fontWeight = FontWeight.SemiBold, fontFamily = ArkSansFamily, color = p.textPrimary, modifier = Modifier.weight(1f))
            trailing()
        }
        Column(verticalArrangement = Arrangement.spacedBy(12.dp), modifier = Modifier.fillMaxWidth().padding(horizontal = 16.dp, vertical = 4.dp), content = content)
    }
}

@Composable
internal fun McSection(text: String) {
    val p = ArkColors.current
    Text(text, fontSize = 12.sp, fontWeight = FontWeight.Medium, fontFamily = ArkSansFamily, color = p.textSecondary, modifier = Modifier.padding(start = 4.dp, top = 4.dp))
}

/** White card, 16dp radius (rounded-2xl), hairline border. */
@Composable
internal fun McCard(dim: Boolean = false, content: @Composable ColumnScope.() -> Unit) {
    val p = ArkColors.current
    val shape = RoundedCornerShape(MaRadius2xl)
    Column(
        verticalArrangement = Arrangement.spacedBy(10.dp),
        modifier = Modifier.fillMaxWidth().clip(shape).background(if (dim) p.subtleFill else p.surface).border(0.8.dp, p.hairline, shape).padding(14.dp),
        content = content
    )
}

@Composable
internal fun McHint(text: String, color: Color? = null) {
    val p = ArkColors.current
    Text(text, fontSize = 12.sp, lineHeight = 16.sp, fontFamily = ArkSansFamily, color = color ?: p.textSecondary)
}

@Composable
internal fun McIconBadge(icon: ImageVector, tint: Color) {
    Box(Modifier.size(34.dp).clip(RoundedCornerShape(MaRadiusXl)).background(tint.copy(alpha = 0.12f)), contentAlignment = Alignment.Center) {
        Icon(icon, null, tint = tint, modifier = Modifier.size(19.dp))
    }
}

/** Row with leading badge, title + sub, and a trailing slot (chevron by default). */
@Composable
internal fun McRow(icon: ImageVector, tint: Color, title: String, sub: String, subColor: Color? = null, trailing: @Composable () -> Unit = { McChevron() }) {
    val p = ArkColors.current
    Row(verticalAlignment = Alignment.CenterVertically, modifier = Modifier.fillMaxWidth()) {
        McIconBadge(icon, tint)
        Spacer(Modifier.width(12.dp))
        Column(Modifier.weight(1f)) {
            Text(title, fontSize = 14.sp, fontWeight = FontWeight.Medium, fontFamily = ArkSansFamily, color = p.textPrimary, maxLines = 1, overflow = TextOverflow.Ellipsis)
            Text(sub, fontSize = 12.sp, fontFamily = ArkSansFamily, color = subColor ?: p.textSecondary, maxLines = 2, overflow = TextOverflow.Ellipsis)
        }
        Spacer(Modifier.width(8.dp))
        trailing()
    }
}

@Composable
internal fun McChevron() {
    val p = ArkColors.current
    Icon(Icons.AutoMirrored.Rounded.KeyboardArrowRight, null, tint = p.textTertiary, modifier = Modifier.size(20.dp))
}

/** Switch: goxf keeps the on-state green (same as desktop SwitchPill). */
@Composable
internal fun McSwitch(on: Boolean, enabled: Boolean = true) {
    val p = ArkColors.current
    val track = when { !enabled -> p.subtleFill; on -> p.emerald; else -> p.hairline }
    Box(Modifier.size(42.dp, 24.dp).clip(CircleShape).background(track).padding(2.dp)) {
        Box(Modifier.align(if (on) Alignment.CenterEnd else Alignment.CenterStart).size(20.dp).clip(CircleShape).background(if (enabled) p.porcelain else p.surface))
    }
}

@Composable
internal fun McSwitchRow(title: String, sub: String?, on: Boolean, enabled: Boolean = true) {
    val p = ArkColors.current
    Row(verticalAlignment = Alignment.CenterVertically, modifier = Modifier.fillMaxWidth()) {
        Column(Modifier.weight(1f)) {
            Text(title, fontSize = 14.sp, fontWeight = FontWeight.Medium, fontFamily = ArkSansFamily, color = if (enabled) p.textPrimary else p.textTertiary)
            if (sub != null) Text(sub, fontSize = 12.sp, fontFamily = ArkSansFamily, color = p.textSecondary)
        }
        Spacer(Modifier.width(10.dp))
        McSwitch(on, enabled)
    }
}

@Composable
internal fun McSegmented(options: List<String>, selected: Int, enabled: Boolean = true) {
    val p = ArkColors.current
    Row(Modifier.fillMaxWidth().clip(CircleShape).background(p.subtleFill).padding(3.dp)) {
        options.forEachIndexed { i, o ->
            val on = i == selected
            Box(
                Modifier.weight(1f).clip(CircleShape).then(if (on) Modifier.background(p.surface).border(0.8.dp, p.hairline, CircleShape) else Modifier).padding(vertical = 7.dp),
                contentAlignment = Alignment.Center
            ) {
                Text(o, fontSize = 13.sp, fontWeight = if (on) FontWeight.Medium else FontWeight.Normal, fontFamily = ArkSansFamily,
                    color = when { !enabled -> p.textTertiary; on -> p.textPrimary; else -> p.textSecondary }, maxLines = 1)
            }
        }
    }
}

/** Mono value in a sunken field with a copy button. */
@Composable
internal fun McCopyField(value: String, enabled: Boolean = true) {
    val p = ArkColors.current
    Row(
        verticalAlignment = Alignment.CenterVertically,
        modifier = Modifier.fillMaxWidth().clip(RoundedCornerShape(MaRadiusLg)).background(p.subtleFill).padding(start = 12.dp, end = 6.dp, top = 6.dp, bottom = 6.dp)
    ) {
        Text(value, fontSize = 12.sp, fontFamily = ArkMonoFamily, color = if (enabled) p.textPrimary else p.textTertiary, maxLines = 1, overflow = TextOverflow.Ellipsis, modifier = Modifier.weight(1f))
        Spacer(Modifier.width(6.dp))
        Box(Modifier.size(30.dp).clip(CircleShape).background(p.surface).border(0.8.dp, p.hairline, CircleShape), contentAlignment = Alignment.Center) {
            Icon(Icons.Rounded.ContentCopy, "复制", tint = if (enabled) p.textPrimary else p.textTertiary, modifier = Modifier.size(15.dp))
        }
    }
}

/** Banner at the top of a page: tinted, icon, title + body, optional action pill. */
@Composable
internal fun McBanner(icon: ImageVector, tint: Color, title: String, body: String, action: String? = null) {
    val p = ArkColors.current
    val shape = RoundedCornerShape(MaRadius2xl)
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
                SsPill(action)
            }
        }
    }
}

/** One line of the activity log: time, who did what, result tag. */
@Composable
internal fun McLogRow(time: String, text: String, tag: String? = null, tagColor: Color? = null) {
    val p = ArkColors.current
    Row(verticalAlignment = Alignment.Top, modifier = Modifier.fillMaxWidth()) {
        Text(time, fontSize = 11.sp, fontFamily = ArkMonoFamily, color = p.textTertiary, modifier = Modifier.width(40.dp).padding(top = 2.dp))
        Text(text, fontSize = 13.sp, lineHeight = 18.sp, fontFamily = ArkSansFamily, color = p.textPrimary, modifier = Modifier.weight(1f))
        if (tag != null) {
            Spacer(Modifier.width(6.dp))
            SsTag(tag, tagColor ?: p.textSecondary)
        }
    }
}

/** Status dot + label. */
@Composable
internal fun McDot(color: Color, label: String) {
    val p = ArkColors.current
    Row(verticalAlignment = Alignment.CenterVertically) {
        Box(Modifier.size(7.dp).clip(CircleShape).background(color))
        Spacer(Modifier.width(5.dp))
        Text(label, fontSize = 12.sp, fontFamily = ArkSansFamily, color = p.textSecondary)
    }
}
