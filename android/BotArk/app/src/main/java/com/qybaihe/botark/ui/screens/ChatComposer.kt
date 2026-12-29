package com.qybaihe.botark.ui.screens

import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.lazy.LazyRow
import androidx.compose.foundation.lazy.itemsIndexed
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.BasicTextField
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.rounded.Add
import androidx.compose.material.icons.rounded.ArrowUpward
import androidx.compose.material.icons.rounded.Close
import androidx.compose.material.icons.rounded.Mic
import androidx.compose.material.icons.rounded.Stop
import androidx.compose.material3.Icon
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.draw.shadow
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.SolidColor
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.input.TextFieldValue
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.qybaihe.botark.model.MobileOutboundAttachment
import com.qybaihe.botark.model.ReplyDraft
import com.qybaihe.botark.model.SyncedBot
import com.qybaihe.botark.tr
import com.qybaihe.botark.ui.components.AttachPickerMenu
import com.qybaihe.botark.ui.components.DraftFileCard
import com.qybaihe.botark.ui.components.ReplyQuoteBar
import com.qybaihe.botark.ui.theme.ArkColors
import com.qybaihe.botark.ui.theme.ArkSansFamily

// Moved out of ChatScreen.kt (#92) and extended: quote bar, 「+」 picker (图片/视频 · 文件), file draft cards.

@Composable
internal fun ChatComposer(
    bot: SyncedBot,
    draft: String,
    onDraftChange: (String) -> Unit,
    canSend: Boolean,
    canAttach: Boolean,
    isTyping: Boolean,
    reply: ReplyDraft?,
    onCancelReply: () -> Unit,
    pendingAttachments: List<MobileOutboundAttachment>,
    onRemoveAttachment: (Int) -> Unit,
    attachError: String?,
    attachMenuOpen: Boolean,
    onAttachClick: () -> Unit,
    onPickMedia: () -> Unit,
    onPickFile: () -> Unit,
    onStop: () -> Unit,
    onSend: () -> Unit,
    /** Upstream #202: system speech recognizer appends to the draft; null hides the mic. */
    onVoice: (() -> Unit)? = null,
    /**
     * Upstream #311 prompt templates need the caret and IME composition: when set, the field edits this
     * value (its text must equal [draft]) and reports through [onDraftValueChange] instead of [onDraftChange].
     */
    draftValue: TextFieldValue? = null,
    onDraftValueChange: ((TextFieldValue) -> Unit)? = null
) {
    val palette = ArkColors.current
    Column {
        if (attachError != null) {
            Text(
                text = attachError,
                fontSize = 11.5.sp,
                color = palette.rose,
                modifier = Modifier.padding(horizontal = 18.dp, vertical = 2.dp)
            )
        }

        if (attachMenuOpen) {
            AttachPickerMenu(onMedia = onPickMedia, onFile = onPickFile, modifier = Modifier.padding(start = 14.dp, top = 4.dp))
        }

        if (pendingAttachments.isNotEmpty()) {
            LazyRow(
                contentPadding = PaddingValues(horizontal = 14.dp, vertical = 4.dp),
                horizontalArrangement = Arrangement.spacedBy(8.dp),
                verticalAlignment = Alignment.CenterVertically,
                modifier = Modifier.fillMaxWidth()
            ) {
                itemsIndexed(pendingAttachments) { idx, att ->
                    if (att.isVisual()) {
                        PendingAttachmentChip(attachment = att, onRemove = { onRemoveAttachment(idx) })
                    } else {
                        DraftFileCard(att.name, draftFileMeta(att), att.mimeType, onRemove = { onRemoveAttachment(idx) })
                    }
                }
            }
        }

        if (reply != null) {
            ReplyQuoteBar(reply.who, reply.quote, onCancel = onCancelReply, modifier = Modifier.padding(start = 14.dp, end = 14.dp, top = 6.dp))
        }

        // Floating Tactile Capsule Composer
        val composerShape = RoundedCornerShape(24.dp)
        Row(
            verticalAlignment = Alignment.Bottom,
            horizontalArrangement = Arrangement.spacedBy(6.dp),
            modifier = Modifier
                .fillMaxWidth()
                .padding(horizontal = 14.dp, vertical = 10.dp)
                .shadow(8.dp, composerShape, ambientColor = Color.Black.copy(alpha = 0.06f))
                .clip(composerShape)
                .background(palette.surface)
                .border(0.9.dp, palette.hairline, composerShape)
                .padding(start = 6.dp, end = 5.dp, top = 5.dp, bottom = 5.dp)
        ) {
            Box(
                contentAlignment = Alignment.Center,
                modifier = Modifier
                    .size(34.dp)
                    .clip(CircleShape)
                    .background(if (attachMenuOpen) palette.accent.copy(alpha = 0.16f) else palette.subtleFill)
                    .clickable(enabled = canSend, onClick = onAttachClick)
            ) {
                Icon(
                    imageVector = if (attachMenuOpen) Icons.Rounded.Close else Icons.Rounded.Add,
                    contentDescription = tr("添加附件"),
                    tint = when {
                        attachMenuOpen -> palette.accent
                        canAttach -> palette.textPrimary
                        else -> palette.textTertiary
                    },
                    modifier = Modifier.size(18.dp)
                )
            }

            if (onVoice != null) {
                Box(
                    contentAlignment = Alignment.Center,
                    modifier = Modifier
                        .size(30.dp)
                        .clip(CircleShape)
                        .background(palette.subtleFill)
                        .clickable(enabled = canSend, onClick = onVoice)
                ) {
                    Icon(
                        imageVector = Icons.Rounded.Mic,
                        contentDescription = tr("语音输入"),
                        tint = if (canSend) palette.textPrimary else palette.textTertiary,
                        modifier = Modifier.size(15.dp)
                    )
                }
            }

            Box(
                contentAlignment = Alignment.CenterStart,
                modifier = Modifier
                    .weight(1f)
                    .padding(horizontal = 4.dp, vertical = 7.dp)
            ) {
                if (draft.isEmpty()) {
                    Text(
                        text = if (canSend) tr("给 ${bot.name} 发消息...") else tr("离线只读"),
                        fontSize = 14.sp,
                        color = palette.textTertiary
                    )
                }
                val fieldStyle = TextStyle(
                    fontSize = 14.sp,
                    fontFamily = ArkSansFamily,
                    color = palette.textPrimary,
                    lineHeight = 19.sp
                )
                if (draftValue != null && onDraftValueChange != null) {
                    BasicTextField(
                        value = draftValue,
                        onValueChange = onDraftValueChange,
                        enabled = canSend,
                        maxLines = 5,
                        textStyle = fieldStyle,
                        cursorBrush = SolidColor(palette.ink),
                        modifier = Modifier.fillMaxWidth()
                    )
                } else {
                    BasicTextField(
                        value = draft,
                        onValueChange = onDraftChange,
                        enabled = canSend,
                        maxLines = 5,
                        textStyle = fieldStyle,
                        cursorBrush = SolidColor(palette.ink),
                        modifier = Modifier.fillMaxWidth()
                    )
                }
            }

            if (isTyping) {
                Box(
                    contentAlignment = Alignment.Center,
                    modifier = Modifier
                        .size(34.dp)
                        .clip(CircleShape)
                        .background(palette.rose)
                        .clickable(onClick = onStop)
                ) {
                    Icon(Icons.Rounded.Stop, contentDescription = tr("停止"), tint = Color.White, modifier = Modifier.size(15.dp))
                }
            } else {
                val ready = canSend && (draft.trim().isNotEmpty() || pendingAttachments.isNotEmpty())
                Box(
                    contentAlignment = Alignment.Center,
                    modifier = Modifier
                        .size(34.dp)
                        .clip(CircleShape)
                        .background(if (ready) palette.ink else palette.subtleFill)
                        .clickable(enabled = ready, onClick = onSend)
                ) {
                    Icon(
                        imageVector = Icons.Rounded.ArrowUpward,
                        contentDescription = tr("发送"),
                        tint = if (ready) palette.onInk else palette.textTertiary,
                        modifier = Modifier.size(16.dp)
                    )
                }
            }
        }
    }
}
