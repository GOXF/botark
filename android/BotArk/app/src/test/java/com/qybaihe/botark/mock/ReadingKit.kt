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
import androidx.compose.foundation.layout.wrapContentHeight
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.rounded.KeyboardArrowLeft
import androidx.compose.material.icons.rounded.Close
import androidx.compose.material.icons.rounded.KeyboardArrowDown
import androidx.compose.material.icons.rounded.KeyboardArrowUp
import androidx.compose.material.icons.rounded.MoreHoriz
import androidx.compose.material.icons.rounded.Search
import androidx.compose.material3.Icon
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.draw.clipToBounds
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.text.AnnotatedString
import androidx.compose.ui.text.SpanStyle
import androidx.compose.ui.text.buildAnnotatedString
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.text.withStyle
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.qybaihe.botark.model.PlatformId
import com.qybaihe.botark.ui.components.PlatformIcon
import com.qybaihe.botark.ui.theme.ArkColors
import com.qybaihe.botark.ui.theme.ArkMonoFamily
import com.qybaihe.botark.ui.theme.ArkSansFamily

/**
 * Test-only building blocks for the #93 mocks (fold / draft / in-chat search / export).
 * Reuses MsgActionsKit (#92). Sizes follow docs/goxf-design.md; highlights use accent, never yellow.
 */

/** Chat screen with the real top-bar shape (34dp round buttons, platform icon, name + status). */
@Composable
internal fun RdChatScreen(
    caption: String,
    top: @Composable () -> Unit = { RdTopBar() },
    composer: @Composable ColumnScope.() -> Unit = { MaComposerRow("") },
    anchorBottom: Boolean = false,
    content: @Composable ColumnScope.() -> Unit
) {
    val p = ArkColors.current
    Column(Modifier.fillMaxSize().background(p.canvas)) {
        Text(
            caption, fontSize = 11.sp, fontFamily = ArkMonoFamily, color = p.textTertiary,
            modifier = Modifier.padding(start = 18.dp, top = 18.dp, end = 18.dp, bottom = 2.dp)
        )
        top()
        Box(Modifier.weight(1f).fillMaxWidth().clipToBounds()) {
            Column(
                verticalArrangement = Arrangement.spacedBy(10.dp),
                modifier = Modifier.fillMaxWidth()
                    .then(if (anchorBottom) Modifier.align(Alignment.BottomStart).wrapContentHeight(Alignment.Bottom, unbounded = true) else Modifier)
                    .padding(horizontal = 14.dp, vertical = 8.dp),
                content = content
            )
        }
        Column(
            verticalArrangement = Arrangement.spacedBy(8.dp),
            modifier = Modifier.fillMaxWidth().background(p.surface).padding(horizontal = 12.dp, vertical = 10.dp),
            content = composer
        )
    }
}

@Composable
internal fun RdRoundButton(icon: ImageVector, desc: String, size: Dp = 34.dp, active: Boolean = false, enabled: Boolean = true) {
    val p = ArkColors.current
    Box(
        Modifier.size(size).clip(CircleShape).background(if (active) p.accent.copy(alpha = 0.14f) else p.surface)
            .border(0.8.dp, p.hairline, CircleShape),
        contentAlignment = Alignment.Center
    ) {
        Icon(
            icon, desc, modifier = Modifier.size(size * 0.55f),
            tint = when { active -> p.accent; enabled -> p.textPrimary; else -> p.textTertiary }
        )
    }
}

@Composable
internal fun RdTopBar(name: String = "Gemini 研究员", status: String = "在线 · 经电脑", moreActive: Boolean = false) {
    val p = ArkColors.current
    Row(verticalAlignment = Alignment.CenterVertically, modifier = Modifier.fillMaxWidth().padding(horizontal = 14.dp, vertical = 9.dp)) {
        RdRoundButton(Icons.AutoMirrored.Rounded.KeyboardArrowLeft, "返回")
        Spacer(Modifier.width(10.dp))
        PlatformIcon(platform = PlatformId.GEMINI, size = 22.dp)
        Spacer(Modifier.width(8.dp))
        Column(Modifier.weight(1f)) {
            Text(name, fontSize = 14.sp, fontWeight = FontWeight.SemiBold, fontFamily = ArkSansFamily, color = p.textPrimary, maxLines = 1, overflow = TextOverflow.Ellipsis)
            Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(4.dp)) {
                Box(Modifier.size(6.dp).clip(CircleShape).background(p.emerald))
                Text(status, fontSize = 11.sp, fontFamily = ArkSansFamily, color = p.textSecondary, maxLines = 1)
            }
        }
        RdRoundButton(Icons.Rounded.Search, "搜索")
        Spacer(Modifier.width(8.dp))
        RdRoundButton(Icons.Rounded.MoreHoriz, "更多", active = moreActive)
    }
}

/** Top bar in search mode: field with the query, n/total, up/down, close. */
@Composable
internal fun RdSearchBar(query: String, current: Int, total: Int) {
    val p = ArkColors.current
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
            Text(query, fontSize = 14.sp, fontFamily = ArkSansFamily, color = p.textPrimary, maxLines = 1, modifier = Modifier.weight(1f))
            Text("$current/$total", fontSize = 12.sp, fontFamily = ArkMonoFamily, color = p.textSecondary, maxLines = 1)
            Spacer(Modifier.width(6.dp))
            MaCircleButton(Icons.Rounded.Close, "清空", filled = false, size = 24.dp)
        }
        RdRoundButton(Icons.Rounded.KeyboardArrowUp, "上一个")
        RdRoundButton(Icons.Rounded.KeyboardArrowDown, "下一个")
        Text("取消", fontSize = 13.sp, fontWeight = FontWeight.Medium, fontFamily = ArkSansFamily, color = p.accent, maxLines = 1)
    }
}

/** Text with every [query] hit tinted; the hit number [currentHit] (0-based, in this text) gets the strong tint. */
@Composable
internal fun rdHighlight(text: String, query: String, currentHit: Int = -1, onDark: Boolean = false): AnnotatedString {
    val p = ArkColors.current
    val weak = SpanStyle(background = p.accent.copy(alpha = if (onDark) 0.45f else 0.16f))
    val strong = SpanStyle(background = p.accent, color = p.onInk, fontWeight = FontWeight.SemiBold)
    return buildAnnotatedString {
        var i = 0; var hit = 0
        while (true) {
            val j = text.indexOf(query, i)
            if (j < 0) { append(text.substring(i)); break }
            append(text.substring(i, j))
            withStyle(if (hit == currentHit) strong else weak) { append(query) }
            hit++; i = j + query.length
        }
    }
}

@Composable
internal fun RdRichBubble(text: AnnotatedString, isUser: Boolean, focused: Boolean = false) {
    val p = ArkColors.current
    MaBubble(isUser, modifier = if (focused) Modifier.border(1.5.dp, p.accent, RoundedCornerShape(18.dp)) else Modifier) {
        Text(text, fontSize = 14.sp, lineHeight = 20.sp, fontFamily = ArkSansFamily, color = if (isUser) p.onInk else p.textPrimary)
    }
}

/** Long bot bubble folded to [visibleLines] with a fade and an "展开全文" row. */
@Composable
internal fun RdFoldedBubble(lines: List<String>, visibleLines: Int) {
    val p = ArkColors.current
    MaBubble(isUser = false) {
        Box {
            Text(
                lines.joinToString("\n"), fontSize = 14.sp, lineHeight = 20.sp, fontFamily = ArkSansFamily, color = p.textPrimary,
                maxLines = visibleLines, overflow = TextOverflow.Clip
            )
            Box(
                Modifier.align(Alignment.BottomStart).fillMaxWidth().height(48.dp)
                    .background(Brush.verticalGradient(listOf(p.surface.copy(alpha = 0f), p.surface)))
            )
        }
        RdFoldToggle("展开全文 · 共 ${lines.size} 行", Icons.Rounded.KeyboardArrowDown)
    }
}

@Composable
internal fun RdFoldToggle(label: String, icon: ImageVector) {
    val p = ArkColors.current
    Row(
        verticalAlignment = Alignment.CenterVertically,
        modifier = Modifier.clip(CircleShape).background(p.accent.copy(alpha = 0.10f)).padding(start = 12.dp, end = 8.dp, top = 6.dp, bottom = 6.dp)
    ) {
        Text(label, fontSize = 13.sp, fontWeight = FontWeight.Medium, fontFamily = ArkSansFamily, color = p.accent, maxLines = 1)
        Spacer(Modifier.width(2.dp))
        Icon(icon, null, tint = p.accent, modifier = Modifier.size(18.dp))
    }
}

/** One-line note under a mock for things that cannot be drawn (system share sheet). */
@Composable
internal fun RdSystemNote(text: String) {
    val p = ArkColors.current
    Text(text, fontSize = 12.sp, fontFamily = ArkSansFamily, color = p.textSecondary, modifier = Modifier.padding(horizontal = 4.dp))
}
