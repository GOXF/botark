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
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.rounded.KeyboardArrowDown
import androidx.compose.material.icons.rounded.KeyboardArrowUp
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
import androidx.compose.ui.draw.shadow
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.text.SpanStyle
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.qybaihe.botark.model.SyncedMessage
import com.qybaihe.botark.model.foldedPreview
import com.qybaihe.botark.model.lineCount
import com.qybaihe.botark.model.shouldFold
import com.qybaihe.botark.ui.components.ReplyQuoteBlock
import com.qybaihe.botark.ui.markdown.Highlight
import com.qybaihe.botark.ui.markdown.MarkdownBody
import com.qybaihe.botark.ui.markdown.highlighted
import com.qybaihe.botark.ui.theme.ArkColors
import com.qybaihe.botark.ui.theme.ArkSansFamily

/**
 * The text part of a chat bubble (moved out of MessageBubble.kt for #93) plus #93's long-message fold
 * and in-chat search tint. [searchQuery] blank = not searching; [strongHit] = current hit's number in this message.
 */
@Composable
internal fun MessageTextBubble(
    message: SyncedMessage,
    quoteWho: String?,
    onOpenLink: (String) -> Unit,
    onCopyCode: (String) -> Unit,
    expanded: Boolean? = null,
    onToggleFold: (() -> Unit)? = null,
    searchQuery: String = "",
    strongHit: Int = -1,
    focused: Boolean = false
) {
    val palette = ArkColors.current
    val isUser = message.isUser
    val bg = if (isUser) palette.ink else palette.surface
    val bubbleShape = RoundedCornerShape(
        topStart = 18.dp, topEnd = 18.dp,
        bottomStart = if (isUser) 18.dp else 6.dp,
        bottomEnd = if (isUser) 6.dp else 18.dp
    )
    // Without a screen-level owner (previews), the bubble keeps its own open/closed state.
    var ownExpanded by remember(message.id) { mutableStateOf(false) }
    val isOpen = expanded ?: ownExpanded
    val toggle = onToggleFold ?: { ownExpanded = !ownExpanded }
    val foldable = remember(message.text) { shouldFold(message.text) }
    val folded = foldable && !isOpen
    val shown = if (folded) remember(message.text) { foldedPreview(message.text) } else message.text
    val hl = if (searchQuery.isBlank()) null else Highlight(
        query = searchQuery.trim(),
        strong = strongHit,
        weak = SpanStyle(background = palette.accent.copy(alpha = if (isUser) 0.45f else 0.16f)),
        strongStyle = SpanStyle(background = palette.accent, color = palette.onInk, fontWeight = FontWeight.SemiBold)
    )

    Column(
        verticalArrangement = Arrangement.spacedBy(8.dp),
        modifier = Modifier
            .shadow(4.dp, bubbleShape, ambientColor = Color.Black.copy(alpha = 0.06f))
            .clip(bubbleShape)
            .background(bg)
            .then(
                when {
                    focused -> Modifier.border(1.5.dp, palette.accent, bubbleShape)
                    isUser -> Modifier
                    else -> Modifier.border(0.8.dp, palette.hairline, bubbleShape)
                }
            )
            .padding(horizontal = 13.dp, vertical = 10.dp)
    ) {
        if (!message.replyQuote.isNullOrBlank() && quoteWho != null) {
            ReplyQuoteBlock(quoteWho, message.replyQuote, onDark = isUser)
        }
        Box {
            if (isUser) {
                val base = remember(shown, palette.accent) { renderMessageText(shown, palette.accent, onOpenLink) }
                val formatted = if (hl == null) base else base.highlighted(hl.query, hl.strong, hl.weak, hl.strongStyle)
                Text(text = formatted, fontSize = 13.8.sp, fontFamily = ArkSansFamily, lineHeight = 20.5.sp, color = palette.onInk)
            } else {
                MarkdownBody(shown, onOpenLink = onOpenLink, onCopyCode = onCopyCode, highlight = hl)
            }
            if (folded) {
                Box(
                    Modifier.align(Alignment.BottomStart).fillMaxWidth().height(48.dp)
                        .background(Brush.verticalGradient(listOf(bg.copy(alpha = 0f), bg)))
                )
            }
        }
        if (foldable) {
            FoldToggle(
                label = if (folded) "展开全文 · 共 ${lineCount(message.text)} 行" else "收起",
                icon = if (folded) Icons.Rounded.KeyboardArrowDown else Icons.Rounded.KeyboardArrowUp,
                onDark = isUser,
                onClick = toggle
            )
        }
    }
}

/** 「展开全文 · 共 N 行」 / 「收起」 pill under a long message (mock p93-1 / p93-2). */
@Composable
private fun FoldToggle(label: String, icon: ImageVector, onDark: Boolean, onClick: () -> Unit) {
    val p = ArkColors.current
    val fg = if (onDark) p.onInk else p.accent
    Row(
        verticalAlignment = Alignment.CenterVertically,
        modifier = Modifier.clip(CircleShape).background(fg.copy(alpha = if (onDark) 0.14f else 0.10f)).clickable(onClick = onClick)
            .padding(start = 12.dp, end = 8.dp, top = 6.dp, bottom = 6.dp)
    ) {
        Text(label, fontSize = 13.sp, fontWeight = FontWeight.Medium, fontFamily = ArkSansFamily, color = fg, maxLines = 1)
        Spacer(Modifier.width(2.dp))
        Icon(icon, null, tint = fg, modifier = Modifier.size(18.dp))
    }
}

/** Floating 「收起这条长消息」 under the top bar while an opened long message runs past the top (mock p93-2). */
@Composable
internal fun FloatingCollapse(onClick: () -> Unit, modifier: Modifier = Modifier) {
    val p = ArkColors.current
    Row(
        verticalAlignment = Alignment.CenterVertically,
        modifier = modifier.shadow(6.dp, CircleShape, ambientColor = Color.Black.copy(alpha = 0.08f)).clip(CircleShape)
            .background(p.surface).border(0.8.dp, p.hairline, CircleShape).clickable(onClick = onClick)
            .padding(start = 12.dp, end = 8.dp, top = 6.dp, bottom = 6.dp)
    ) {
        Text("收起这条长消息", fontSize = 12.sp, fontWeight = FontWeight.Medium, fontFamily = ArkSansFamily, color = p.textPrimary, maxLines = 1)
        Icon(Icons.Rounded.KeyboardArrowUp, null, tint = p.textSecondary, modifier = Modifier.size(18.dp))
    }
}
