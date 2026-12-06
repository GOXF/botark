package com.qybaihe.botark.ui.screens

import android.content.ContentResolver
import android.content.Context
import android.graphics.Bitmap
import android.graphics.BitmapFactory
import android.net.Uri
import android.provider.OpenableColumns
import android.util.Base64
import android.widget.MediaController
import android.widget.VideoView
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.PickVisualMediaRequest
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.foundation.Image
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.imePadding
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.layout.widthIn
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.LazyRow
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.lazy.itemsIndexed
import androidx.compose.foundation.lazy.rememberLazyListState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.BasicTextField
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.rounded.InsertDriveFile
import androidx.compose.material.icons.automirrored.rounded.KeyboardArrowLeft
import androidx.compose.material.icons.rounded.Add
import androidx.compose.material.icons.rounded.ArrowUpward
import androidx.compose.material.icons.rounded.CheckCircle
import androidx.compose.material.icons.rounded.Close
import androidx.compose.material.icons.rounded.EditNote
import androidx.compose.material.icons.rounded.Image
import androidx.compose.material.icons.rounded.PlayArrow
import androidx.compose.material.icons.rounded.Shield
import androidx.compose.material.icons.rounded.Stop
import androidx.compose.material.icons.rounded.Terminal
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.Icon
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.draw.shadow
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.ImageBitmap
import androidx.compose.ui.graphics.SolidColor
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.text.AnnotatedString
import androidx.compose.ui.text.LinkAnnotation
import androidx.compose.ui.text.TextLinkStyles
import androidx.compose.ui.text.style.TextDecoration
import androidx.compose.ui.text.withLink
import com.qybaihe.botark.ui.components.DeliveryLine
import com.qybaihe.botark.ui.components.ReplyQuoteBlock
import com.qybaihe.botark.ui.markdown.MarkdownBody
import com.qybaihe.botark.ui.markdown.inlineAnnotated
import androidx.compose.foundation.combinedClickable
import com.qybaihe.botark.ui.components.FileCard
import androidx.compose.ui.text.SpanStyle
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.buildAnnotatedString
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.text.withStyle
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.compose.ui.viewinterop.AndroidView
import androidx.compose.ui.window.Dialog
import androidx.compose.ui.window.DialogProperties
import com.qybaihe.botark.model.ConnectionStatus
import com.qybaihe.botark.model.MobileOutboundAttachment
import com.qybaihe.botark.model.PendingApprovalItem
import com.qybaihe.botark.model.SyncedBot
import com.qybaihe.botark.model.SyncedMediaPart
import com.qybaihe.botark.model.SyncedMessage
import com.qybaihe.botark.model.SyncedToolCall
import com.qybaihe.botark.ui.components.BotAvatar
import com.qybaihe.botark.ui.components.PlatformBadgePill
import com.qybaihe.botark.ui.components.PlatformIcon
import com.qybaihe.botark.ui.components.decodeBase64Image
import com.qybaihe.botark.ui.theme.ArkColors
import com.qybaihe.botark.ui.theme.ArkMonoFamily
import com.qybaihe.botark.ui.theme.ArkSansFamily
import com.qybaihe.botark.ui.theme.LivingPulseDot
import com.qybaihe.botark.ui.theme.dotColor

// Moved out of ChatScreen.kt (was 1016 lines) when P1 touched message rendering.

@OptIn(androidx.compose.foundation.ExperimentalFoundationApi::class)
@Composable
internal fun MessageBubbleRow(
    message: SyncedMessage,
    onOpenImage: (ImageBitmap) -> Unit,
    onOpenVideo: (SyncedMediaPart) -> Unit,
    onOpenFile: (SyncedMediaPart) -> Unit = {},
    onOpenLink: (String) -> Unit = {},
    onRetry: (() -> Unit)? = null,
    /** #92: long press opens the message menu. */
    onLongPress: (() -> Unit)? = null,
    /** #92: who the quote block names (「你」 or the bot); null hides it. */
    quoteWho: String? = null,
    onCopyCode: (String) -> Unit = {}
) {
    val palette = ArkColors.current
    Row(
        horizontalArrangement = if (message.isUser) Arrangement.End else Arrangement.Start,
        modifier = Modifier.fillMaxWidth()
    ) {
        Column(
            horizontalAlignment = if (message.isUser) Alignment.End else Alignment.Start,
            verticalArrangement = Arrangement.spacedBy(6.dp),
            modifier = Modifier
                .widthIn(max = 314.dp)
                .then(if (onLongPress != null) Modifier.combinedClickable(indication = null, interactionSource = null, onClick = {}, onLongClick = onLongPress) else Modifier)
        ) {
            if (!message.tools.isNullOrEmpty()) {
                Column(verticalArrangement = Arrangement.spacedBy(4.dp)) {
                    message.tools.forEach { ToolCallPill(it) }
                }
            }

            if (!message.media.isNullOrEmpty()) {
                message.media.forEach { part ->
                    val lowerPath = part.path.lowercase()
                    val isVideoPart = part.kind == "video" ||
                        part.mimeType?.startsWith("video/") == true ||
                        lowerPath.startsWith("data:video/") ||
                        lowerPath.endsWith(".mp4") ||
                        lowerPath.endsWith(".mov") ||
                        lowerPath.endsWith(".webm")
                    when {
                        part.kind == "image" || (!isVideoPart && lowerPath.startsWith("data:image/")) -> {
                            val bmp = remember(part.path) { decodeBase64Image(part.path) }
                            if (bmp != null) {
                                Image(
                                    bitmap = bmp,
                                    contentDescription = part.name,
                                    contentScale = ContentScale.Fit,
                                    modifier = Modifier
                                        .widthIn(max = 232.dp)
                                        .clip(RoundedCornerShape(14.dp))
                                        .border(0.8.dp, palette.hairline, RoundedCornerShape(14.dp))
                                        .clickable { onOpenImage(bmp) }
                                )
                            } else {
                                val syncing = !part.path.startsWith("data:")
                                MediaCardPill(
                                    title = part.name ?: part.path.substringAfterLast('/'),
                                    subtitle = if (syncing) "正在从工作区同步图片..." else "图片附件",
                                    isSyncing = syncing,
                                    isVideo = false,
                                    onClick = null
                                )
                            }
                        }
                        isVideoPart -> {
                            val ready = part.path.startsWith("data:video/")
                            MediaCardPill(
                                title = part.name ?: part.path.substringAfterLast('/'),
                                subtitle = if (ready) "点击播放视频" else "正在同步视频...",
                                isSyncing = !ready,
                                isVideo = true,
                                onClick = if (ready) ({ onOpenVideo(part) }) else null
                            )
                        }
                        else -> FileCard(part, onOpenFile)
                    }
                }
            }

            if (message.text.isNotEmpty()) {
                val bubbleShape = RoundedCornerShape(
                    topStart = 18.dp,
                    topEnd = 18.dp,
                    bottomStart = if (message.isUser) 18.dp else 6.dp,
                    bottomEnd = if (message.isUser) 6.dp else 18.dp
                )
                Column(
                    verticalArrangement = Arrangement.spacedBy(8.dp),
                    modifier = Modifier
                        .shadow(4.dp, bubbleShape, ambientColor = Color.Black.copy(alpha = 0.06f))
                        .clip(bubbleShape)
                        .background(if (message.isUser) palette.ink else palette.surface)
                        .then(
                            if (message.isUser) Modifier else Modifier.border(0.8.dp, palette.hairline, bubbleShape)
                        )
                        .padding(horizontal = 13.dp, vertical = 10.dp)
                ) {
                    if (!message.replyQuote.isNullOrBlank() && quoteWho != null) {
                        ReplyQuoteBlock(quoteWho, message.replyQuote, onDark = message.isUser)
                    }
                    if (message.isUser) {
                        val formatted = remember(message.text, palette.accent) { renderMessageText(message.text, palette.accent, onOpenLink) }
                        Text(
                            text = formatted,
                            fontSize = 13.8.sp,
                            fontFamily = ArkSansFamily,
                            lineHeight = 20.5.sp,
                            color = palette.onInk
                        )
                    } else {
                        MarkdownBody(message.text, onOpenLink = onOpenLink, onCopyCode = onCopyCode)
                    }
                }
            }

            if (!message.error.isNullOrEmpty()) {
                Text(text = message.error, fontSize = 11.sp, color = palette.rose)
            }
            if (message.isUser) DeliveryLine(message.delivery, onRetry)
        }
    }
}

@Composable
private fun MediaCardPill(
    title: String,
    subtitle: String,
    isSyncing: Boolean,
    isVideo: Boolean,
    onClick: (() -> Unit)?
) {
    val palette = ArkColors.current
    val shape = RoundedCornerShape(14.dp)
    Row(
        verticalAlignment = Alignment.CenterVertically,
        horizontalArrangement = Arrangement.spacedBy(9.dp),
        modifier = Modifier
            .widthIn(max = 240.dp)
            .clip(shape)
            .background(palette.surface)
            .border(0.8.dp, palette.hairline, shape)
            .then(if (onClick != null) Modifier.clickable(onClick = onClick) else Modifier)
            .padding(horizontal = 11.dp, vertical = 8.5.dp)
    ) {
        Box(
            contentAlignment = Alignment.Center,
            modifier = Modifier
                .size(30.dp)
                .clip(CircleShape)
                .background(if (isVideo) palette.ink else palette.subtleFill)
        ) {
            when {
                isSyncing -> CircularProgressIndicator(
                    strokeWidth = 1.6.dp,
                    color = if (isVideo) palette.onInk else palette.accent,
                    modifier = Modifier.size(14.dp)
                )
                isVideo -> Icon(
                    imageVector = Icons.Rounded.PlayArrow,
                    contentDescription = null,
                    tint = palette.onInk,
                    modifier = Modifier.size(17.dp)
                )
                subtitle.contains("图片") -> Icon(
                    imageVector = Icons.Rounded.Image,
                    contentDescription = null,
                    tint = palette.textSecondary,
                    modifier = Modifier.size(15.dp)
                )
                else -> Icon(
                    imageVector = Icons.AutoMirrored.Rounded.InsertDriveFile,
                    contentDescription = null,
                    tint = palette.textSecondary,
                    modifier = Modifier.size(15.dp)
                )
            }
        }
        Column(modifier = Modifier.weight(1f, fill = false)) {
            Text(
                text = title.ifBlank { "媒体附件" },
                fontSize = 12.sp,
                fontFamily = ArkSansFamily,
                fontWeight = FontWeight.Medium,
                color = palette.textPrimary,
                maxLines = 1,
                overflow = TextOverflow.Ellipsis
            )
            Text(
                text = subtitle,
                fontSize = 10.5.sp,
                color = palette.textSecondary,
                maxLines = 1,
                overflow = TextOverflow.Ellipsis
            )
        }
    }
}

/** **bold**, `code` and tappable http(s) links (other schemes stay plain text). Shared with Markdown (#92). */
internal fun renderMessageText(raw: String, linkColor: Color, onOpenLink: (String) -> Unit): AnnotatedString =
    inlineAnnotated(raw, linkColor, Color.Transparent, onOpenLink)

@Composable
private fun ToolCallPill(tool: SyncedToolCall) {
    val palette = ArkColors.current
    Row(
        verticalAlignment = Alignment.CenterVertically,
        horizontalArrangement = Arrangement.spacedBy(5.dp),
        modifier = Modifier
            .clip(CircleShape)
            .background(palette.surface)
            .border(0.8.dp, palette.hairline, CircleShape)
            .padding(horizontal = 9.dp, vertical = 4.5.dp)
    ) {
        when (tool.status) {
            "running" -> CircularProgressIndicator(
                strokeWidth = 1.6.dp,
                color = palette.accent,
                modifier = Modifier.size(11.dp)
            )
            "completed" -> Icon(
                Icons.Rounded.CheckCircle,
                contentDescription = null,
                tint = palette.emerald,
                modifier = Modifier.size(12.dp)
            )
            "errored", "failed" -> Icon(
                Icons.Rounded.Close,
                contentDescription = null,
                tint = palette.rose,
                modifier = Modifier.size(12.dp)
            )
            else -> Icon(
                Icons.Rounded.Terminal,
                contentDescription = null,
                tint = palette.textSecondary,
                modifier = Modifier.size(11.dp)
            )
        }
        Text(
            text = tool.name,
            fontSize = 10.5.sp,
            fontFamily = ArkMonoFamily,
            color = palette.textPrimary
        )
        if (!tool.summary.isNullOrBlank()) {
            Text(
                text = tool.summary,
                fontSize = 11.sp,
                color = palette.textSecondary,
                maxLines = 1,
                overflow = TextOverflow.Ellipsis
            )
        }
    }
}
