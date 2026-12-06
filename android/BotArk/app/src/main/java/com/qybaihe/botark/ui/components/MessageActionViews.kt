package com.qybaihe.botark.ui.components

import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.layout.widthIn
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.rounded.InsertDriveFile
import androidx.compose.material.icons.automirrored.rounded.Undo
import androidx.compose.material.icons.rounded.CheckCircle
import androidx.compose.material.icons.rounded.Close
import androidx.compose.material.icons.rounded.ContentCopy
import androidx.compose.material.icons.rounded.FormatQuote
import androidx.compose.material.icons.rounded.PermMedia
import androidx.compose.material.icons.rounded.Replay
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
import com.qybaihe.botark.model.MessageAction
import com.qybaihe.botark.ui.theme.ArkColors
import com.qybaihe.botark.ui.theme.ArkSansFamily

// #92 message actions. Sizes follow docs/goxf-design.md: text 11/12/13/14, radius md 6 / lg 8 / xl 12 / full.

private fun MessageAction.icon(): ImageVector = when (this) {
    MessageAction.COPY -> Icons.Rounded.ContentCopy
    MessageAction.QUOTE -> Icons.Rounded.FormatQuote
    MessageAction.RESEND -> Icons.Rounded.Replay
    MessageAction.RECALL -> Icons.AutoMirrored.Rounded.Undo
}

/** Long-press menu (rounded-xl surface, 13sp rows); 撤回 in rose. */
@Composable
fun MessageActionMenu(actions: List<MessageAction>, onPick: (MessageAction) -> Unit, modifier: Modifier = Modifier) {
    val p = ArkColors.current
    Column(
        modifier.width(188.dp).clip(RoundedCornerShape(12.dp)).background(p.surface)
            .border(0.8.dp, p.hairline, RoundedCornerShape(12.dp)).padding(4.dp)
    ) {
        actions.forEach { action ->
            val danger = action == MessageAction.RECALL
            Row(
                verticalAlignment = Alignment.CenterVertically,
                modifier = Modifier.fillMaxWidth().clip(RoundedCornerShape(6.dp)).clickable { onPick(action) }
                    .padding(horizontal = 10.dp, vertical = 9.dp)
            ) {
                Icon(action.icon(), null, tint = if (danger) p.rose else p.textSecondary, modifier = Modifier.size(18.dp))
                Spacer(Modifier.width(10.dp))
                Text(action.label, fontSize = 13.sp, fontFamily = ArkSansFamily, color = if (danger) p.rose else p.textPrimary, maxLines = 1)
            }
        }
    }
}

@Composable
fun SmallCircleButton(icon: ImageVector, desc: String, size: Dp = 28.dp, onClick: () -> Unit) {
    val p = ArkColors.current
    Box(
        Modifier.size(size).clip(CircleShape).background(p.subtleFill).clickable(onClick = onClick),
        contentAlignment = Alignment.Center
    ) {
        Icon(icon, desc, tint = p.textSecondary, modifier = Modifier.size(size * 0.55f))
    }
}

/** Quote bar above the composer: who, first two lines, cancel. */
@Composable
fun ReplyQuoteBar(who: String, quote: String, onCancel: () -> Unit, modifier: Modifier = Modifier) {
    val p = ArkColors.current
    Row(
        verticalAlignment = Alignment.CenterVertically,
        modifier = modifier.fillMaxWidth().clip(RoundedCornerShape(8.dp)).background(p.subtleFill).padding(end = 4.dp)
    ) {
        Box(Modifier.width(3.dp).height(52.dp).background(p.accent))
        Column(Modifier.weight(1f).padding(start = 10.dp, top = 6.dp, bottom = 6.dp, end = 6.dp)) {
            Text("引用 $who", fontSize = 11.sp, fontWeight = FontWeight.Medium, fontFamily = ArkSansFamily, color = p.accent, maxLines = 1)
            Text(
                quote, fontSize = 12.sp, lineHeight = 16.sp, fontFamily = ArkSansFamily, color = p.textSecondary,
                maxLines = 2, overflow = TextOverflow.Ellipsis
            )
        }
        SmallCircleButton(Icons.Rounded.Close, "取消引用", onClick = onCancel)
    }
}

/** Quote block inside a sent bubble; [onDark] for the user's ink bubble. */
@Composable
fun ReplyQuoteBlock(who: String, quote: String, onDark: Boolean) {
    val p = ArkColors.current
    val fg = if (onDark) p.onInk else p.textPrimary
    Row(Modifier.clip(RoundedCornerShape(6.dp)).background(fg.copy(alpha = 0.10f)).padding(end = 10.dp)) {
        Box(Modifier.width(3.dp).height(48.dp).background(p.accent))
        Column(Modifier.padding(start = 8.dp, top = 6.dp, bottom = 6.dp)) {
            Text(who, fontSize = 11.sp, fontWeight = FontWeight.Medium, fontFamily = ArkSansFamily, color = fg.copy(alpha = 0.85f), maxLines = 1)
            Text(
                quote, fontSize = 12.sp, lineHeight = 16.sp, fontFamily = ArkSansFamily, color = fg.copy(alpha = 0.75f),
                maxLines = 2, overflow = TextOverflow.Ellipsis
            )
        }
    }
}

/** 「你撤回了一条消息」 one-line notice where the bubble was. */
@Composable
fun RecalledNotice(modifier: Modifier = Modifier) {
    val p = ArkColors.current
    Row(modifier.fillMaxWidth(), horizontalArrangement = androidx.compose.foundation.layout.Arrangement.Center) {
        Text(
            "你撤回了一条消息", fontSize = 12.sp, fontFamily = ArkSansFamily, color = p.textSecondary,
            modifier = Modifier.clip(CircleShape).background(p.subtleFill).padding(horizontal = 12.dp, vertical = 5.dp)
        )
    }
}

/** Full-pill toast, e.g. 「已复制」. */
@Composable
fun PillToast(text: String, modifier: Modifier = Modifier, icon: ImageVector = Icons.Rounded.CheckCircle) {
    val p = ArkColors.current
    Row(
        verticalAlignment = Alignment.CenterVertically,
        modifier = modifier.clip(CircleShape).background(p.ink).padding(horizontal = 16.dp, vertical = 10.dp)
    ) {
        Icon(icon, null, tint = p.emerald, modifier = Modifier.size(18.dp))
        Spacer(Modifier.width(8.dp))
        Text(text, fontSize = 14.sp, fontWeight = FontWeight.Medium, fontFamily = ArkSansFamily, color = p.onInk, maxLines = 1)
    }
}

/** 「+」 picker: 图片/视频 (photo picker) or 文件 (system document picker). */
@Composable
fun AttachPickerMenu(onMedia: () -> Unit, onFile: () -> Unit, modifier: Modifier = Modifier) {
    val p = ArkColors.current
    Column(
        modifier.width(208.dp).clip(RoundedCornerShape(12.dp)).background(p.surface)
            .border(0.8.dp, p.hairline, RoundedCornerShape(12.dp)).padding(4.dp)
    ) {
        PickRow(Icons.Rounded.PermMedia, "图片/视频", "从相册选", p.prismBlue, onMedia)
        PickRow(Icons.AutoMirrored.Rounded.InsertDriveFile, "文件", "PDF、表格、压缩包等", p.prismViolet, onFile)
    }
}

@Composable
private fun PickRow(icon: ImageVector, title: String, hint: String, tint: Color, onClick: () -> Unit) {
    val p = ArkColors.current
    Row(
        verticalAlignment = Alignment.CenterVertically,
        modifier = Modifier.fillMaxWidth().clip(RoundedCornerShape(6.dp)).clickable(onClick = onClick)
            .padding(horizontal = 10.dp, vertical = 8.dp)
    ) {
        Box(Modifier.size(32.dp).clip(CircleShape).background(tint.copy(alpha = 0.14f)), contentAlignment = Alignment.Center) {
            Icon(icon, null, tint = tint, modifier = Modifier.size(18.dp))
        }
        Spacer(Modifier.width(10.dp))
        Column {
            Text(title, fontSize = 13.sp, fontWeight = FontWeight.Medium, fontFamily = ArkSansFamily, color = p.textPrimary, maxLines = 1)
            Text(hint, fontSize = 12.sp, fontFamily = ArkSansFamily, color = p.textSecondary, maxLines = 1)
        }
    }
}

/** A picked file waiting in the composer: icon, name, size · type · 待发送, remove. */
@Composable
fun DraftFileCard(name: String, meta: String, mimeType: String, onRemove: () -> Unit, modifier: Modifier = Modifier) {
    val p = ArkColors.current
    val kind = chatFileKind(name, mimeType)
    val icon = kind.icon()
    val tint = kind.tint(p)
    Row(
        verticalAlignment = Alignment.CenterVertically,
        modifier = modifier.widthIn(max = 260.dp).clip(RoundedCornerShape(12.dp)).background(p.canvas)
            .border(0.8.dp, p.hairline, RoundedCornerShape(12.dp)).padding(start = 10.dp, top = 8.dp, bottom = 8.dp, end = 4.dp)
    ) {
        Box(Modifier.size(36.dp).clip(RoundedCornerShape(8.dp)).background(tint.copy(alpha = 0.14f)), contentAlignment = Alignment.Center) {
            Icon(icon, null, tint = tint, modifier = Modifier.size(20.dp))
        }
        Column(Modifier.weight(1f, fill = false).padding(horizontal = 10.dp)) {
            Text(name, fontSize = 13.sp, fontWeight = FontWeight.Medium, fontFamily = ArkSansFamily, color = p.textPrimary, maxLines = 1, overflow = TextOverflow.Ellipsis)
            Text(meta, fontSize = 11.sp, fontFamily = ArkSansFamily, color = p.textSecondary, maxLines = 1)
        }
        SmallCircleButton(Icons.Rounded.Close, "移除附件", onClick = onRemove)
    }
}
