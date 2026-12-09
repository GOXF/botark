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
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.layout.widthIn
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.rounded.Add
import androidx.compose.material.icons.rounded.ArrowUpward
import androidx.compose.material.icons.rounded.Close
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
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.qybaihe.botark.ui.theme.ArkColors
import com.qybaihe.botark.ui.theme.ArkMonoFamily
import com.qybaihe.botark.ui.theme.ArkSansFamily

/**
 * Test-only building blocks for the #92 mocks (copy / quote / resend / recall / markdown / attach).
 * Sizes follow docs/goxf-design.md: text 11/12/13/14/15, radius md 6 / lg 8 / xl 12 / 2xl 16 / full.
 */
internal val MaRadiusMd = 6.dp
internal val MaRadiusLg = 8.dp
internal val MaRadiusXl = 12.dp
internal val MaRadius2xl = 16.dp

@Composable
internal fun MaScreen(caption: String, composer: @Composable ColumnScope.() -> Unit, content: @Composable ColumnScope.() -> Unit) {
    val p = ArkColors.current
    Column(Modifier.fillMaxSize().background(p.canvas)) {
        Text(
            caption, fontSize = 11.sp, fontFamily = ArkMonoFamily, color = p.textTertiary,
            modifier = Modifier.padding(start = 18.dp, top = 22.dp, end = 18.dp, bottom = 6.dp)
        )
        Column(
            verticalArrangement = Arrangement.spacedBy(10.dp),
            modifier = Modifier.weight(1f).fillMaxWidth().padding(horizontal = 14.dp, vertical = 8.dp),
            content = content
        )
        Column(
            verticalArrangement = Arrangement.spacedBy(8.dp),
            modifier = Modifier.fillMaxWidth().background(p.surface).padding(horizontal = 12.dp, vertical = 10.dp),
            content = composer
        )
    }
}

/** Bubble shell matching MessageBubbleRow (18/6 corners, ink for the user, surface + hairline for bots). */
@Composable
internal fun MaBubble(isUser: Boolean, modifier: Modifier = Modifier, maxWidth: Dp = 314.dp, content: @Composable ColumnScope.() -> Unit) {
    val p = ArkColors.current
    val shape = RoundedCornerShape(18.dp, 18.dp, if (isUser) 6.dp else 18.dp, if (isUser) 18.dp else 6.dp)
    Row(Modifier.fillMaxWidth(), horizontalArrangement = if (isUser) Arrangement.End else Arrangement.Start) {
        Column(
            verticalArrangement = Arrangement.spacedBy(8.dp),
            modifier = modifier
                .widthIn(max = maxWidth)
                .clip(shape)
                .background(if (isUser) p.ink else p.surface)
                .then(if (isUser) Modifier else Modifier.border(0.8.dp, p.hairline, shape))
                .padding(horizontal = 13.dp, vertical = 10.dp),
            content = content
        )
    }
}

@Composable
internal fun MaBubbleText(text: String, isUser: Boolean) {
    val p = ArkColors.current
    Text(text, fontSize = 14.sp, lineHeight = 20.sp, fontFamily = ArkSansFamily, color = if (isUser) p.onInk else p.textPrimary)
}

@Composable
internal fun MaTextBubble(text: String, isUser: Boolean) = MaBubble(isUser) { MaBubbleText(text, isUser) }

/** Quote block inside a sent bubble: who + first two lines of the quoted message. */
@Composable
internal fun MaQuoteBlock(who: String, quoted: String, onDark: Boolean) {
    val p = ArkColors.current
    val fg = if (onDark) p.onInk else p.textPrimary
    Row(
        Modifier.clip(RoundedCornerShape(MaRadiusMd)).background(fg.copy(alpha = 0.10f)).padding(end = 10.dp)
    ) {
        Box(Modifier.width(3.dp).height(48.dp).background(p.accent))
        Column(Modifier.padding(start = 8.dp, top = 6.dp, bottom = 6.dp)) {
            Text(who, fontSize = 11.sp, fontWeight = FontWeight.Medium, fontFamily = ArkSansFamily, color = fg.copy(alpha = 0.85f))
            Text(
                quoted, fontSize = 12.sp, lineHeight = 16.sp, fontFamily = ArkSansFamily, color = fg.copy(alpha = 0.75f),
                maxLines = 2, overflow = TextOverflow.Ellipsis
            )
        }
    }
}

@Composable
internal fun MaCircleButton(icon: ImageVector, desc: String, filled: Boolean, size: Dp = 36.dp) {
    val p = ArkColors.current
    Box(
        Modifier.size(size).clip(CircleShape).background(if (filled) p.ink else p.subtleFill),
        contentAlignment = Alignment.Center
    ) {
        Icon(icon, desc, tint = if (filled) p.onInk else p.textSecondary, modifier = Modifier.size(size * 0.55f))
    }
}

/** Composer: attach button, input field (rounded-lg, sunken fill), send button. */
@Composable
internal fun MaComposerRow(text: String, placeholder: String = "发消息…", attachActive: Boolean = false) {
    val p = ArkColors.current
    Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(8.dp)) {
        Box(
            Modifier.size(36.dp).clip(CircleShape).background(if (attachActive) p.accent.copy(alpha = 0.16f) else p.subtleFill),
            contentAlignment = Alignment.Center
        ) { Icon(Icons.Rounded.Add, "附件", tint = if (attachActive) p.accent else p.textSecondary, modifier = Modifier.size(20.dp)) }
        Box(
            Modifier.weight(1f).clip(RoundedCornerShape(MaRadiusLg)).background(p.subtleFill).padding(horizontal = 12.dp, vertical = 9.dp)
        ) {
            Text(
                text.ifEmpty { placeholder }, fontSize = 14.sp, lineHeight = 20.sp, fontFamily = ArkSansFamily,
                color = if (text.isEmpty()) p.textTertiary else p.textPrimary, maxLines = 3, overflow = TextOverflow.Ellipsis
            )
        }
        MaCircleButton(Icons.Rounded.ArrowUpward, "发送", filled = text.isNotEmpty())
    }
}

/** Quote bar above the input: who, first two lines, close button. */
@Composable
internal fun MaQuoteBar(who: String, quoted: String) {
    val p = ArkColors.current
    Row(
        verticalAlignment = Alignment.CenterVertically,
        modifier = Modifier.fillMaxWidth().clip(RoundedCornerShape(MaRadiusLg)).background(p.subtleFill).padding(end = 4.dp)
    ) {
        Box(Modifier.width(3.dp).height(52.dp).background(p.accent))
        Column(Modifier.weight(1f).padding(start = 10.dp, top = 6.dp, bottom = 6.dp, end = 6.dp)) {
            Text("引用 $who", fontSize = 11.sp, fontWeight = FontWeight.Medium, fontFamily = ArkSansFamily, color = p.accent)
            Text(
                quoted, fontSize = 12.sp, lineHeight = 16.sp, fontFamily = ArkSansFamily, color = p.textSecondary,
                maxLines = 2, overflow = TextOverflow.Ellipsis
            )
        }
        MaCircleButton(Icons.Rounded.Close, "取消引用", filled = false, size = 28.dp)
    }
}

/** Menu surface (rounded-xl) with 13sp items (rounded-md rows). */
@Composable
internal fun MaMenu(items: List<Triple<ImageVector, String, Boolean>>, modifier: Modifier = Modifier) {
    val p = ArkColors.current
    Column(
        modifier.width(188.dp).clip(RoundedCornerShape(MaRadiusXl)).background(p.surface)
            .border(0.8.dp, p.hairline, RoundedCornerShape(MaRadiusXl)).padding(4.dp)
    ) {
        items.forEach { (icon, label, danger) ->
            val c = if (danger) p.rose else p.textPrimary
            Row(
                verticalAlignment = Alignment.CenterVertically,
                modifier = Modifier.fillMaxWidth().clip(RoundedCornerShape(MaRadiusMd)).padding(horizontal = 10.dp, vertical = 9.dp)
            ) {
                Icon(icon, null, tint = if (danger) p.rose else p.textSecondary, modifier = Modifier.size(18.dp))
                Spacer(Modifier.width(10.dp))
                Text(label, fontSize = 13.sp, fontFamily = ArkSansFamily, color = c, maxLines = 1)
            }
        }
    }
}

/** Full-pill snackbar. */
@Composable
internal fun MaToast(icon: ImageVector, text: String) {
    val p = ArkColors.current
    Row(
        verticalAlignment = Alignment.CenterVertically,
        modifier = Modifier.clip(CircleShape).background(p.ink).padding(horizontal = 16.dp, vertical = 10.dp)
    ) {
        Icon(icon, null, tint = p.emerald, modifier = Modifier.size(18.dp))
        Spacer(Modifier.width(8.dp))
        Text(text, fontSize = 14.sp, fontWeight = FontWeight.Medium, fontFamily = ArkSansFamily, color = p.onInk, maxLines = 1)
    }
}

internal val MaScrim = Color.Black.copy(alpha = 0.40f)
