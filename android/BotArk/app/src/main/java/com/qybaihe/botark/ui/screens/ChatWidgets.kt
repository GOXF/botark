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
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.layout.widthIn
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.rounded.KeyboardArrowLeft
import androidx.compose.material.icons.rounded.Check
import androidx.compose.material.icons.rounded.Computer
import androidx.compose.material.icons.rounded.History
import androidx.compose.material.icons.rounded.Language
import androidx.compose.material.icons.rounded.Shield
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
import com.qybaihe.botark.model.InteractionRecord
import com.qybaihe.botark.model.OptionLook
import com.qybaihe.botark.model.OptionView
import com.qybaihe.botark.model.PendingApprovalItem
import com.qybaihe.botark.model.SyncedCard
import com.qybaihe.botark.model.SyncedOption
import com.qybaihe.botark.model.decisionLabel
import com.qybaihe.botark.model.sourceLabel
import com.qybaihe.botark.ui.theme.ArkColors
import com.qybaihe.botark.ui.theme.ArkSansFamily
import java.text.SimpleDateFormat
import java.util.Date
import java.util.Locale

/** #94 option buttons, progress cards and answered approvals (mocks p94-3 / p94-4). */

fun clockOf(at: Double): String = SimpleDateFormat("HH:mm", Locale.getDefault()).format(Date(at.toLong()))

/** Full-row option buttons; after a choice the chosen one is filled with a check and the rest are greyed out. */
@Composable
internal fun OptionButtons(option: SyncedOption, view: OptionView, onPick: (String, Int) -> Unit, modifier: Modifier = Modifier) {
    val p = ArkColors.current
    val shape = RoundedCornerShape(14.dp)
    Column(verticalArrangement = Arrangement.spacedBy(6.dp), modifier = modifier.widthIn(max = 320.dp).fillMaxWidth()) {
        option.options.forEachIndexed { i, label ->
            val look = view.looks.getOrElse(i) { OptionLook.IDLE }
            val bg = when (look) { OptionLook.CHOSEN -> p.ink; OptionLook.SENDING -> p.subtleFill; else -> p.canvas }
            val fg = when (look) { OptionLook.CHOSEN -> p.onInk; OptionLook.OTHER -> p.textTertiary; else -> p.textPrimary }
            Row(
                verticalAlignment = Alignment.CenterVertically,
                modifier = Modifier.fillMaxWidth().clip(shape).background(bg)
                    .then(if (look == OptionLook.CHOSEN) Modifier else Modifier.border(0.8.dp, p.hairline, shape))
                    .clickable(enabled = !view.locked) { onPick(label, i) }
                    .padding(horizontal = 12.dp, vertical = 10.dp)
            ) {
                Text(label, fontSize = 14.sp, lineHeight = 20.sp, fontFamily = ArkSansFamily, color = fg, modifier = Modifier.weight(1f))
                when (look) {
                    OptionLook.CHOSEN -> Icon(Icons.Rounded.Check, "已选", tint = p.onInk, modifier = Modifier.size(18.dp))
                    OptionLook.SENDING -> Text("发送中…", fontSize = 12.sp, fontFamily = ArkSansFamily, color = p.textSecondary)
                    else -> {}
                }
            }
        }
        view.status?.let { StatusLine(it, if (view.looks.contains(OptionLook.SENDING)) p.amber else p.emerald) }
    }
}

@Composable
internal fun StatusLine(text: String, dot: Color) {
    val p = ArkColors.current
    Row(verticalAlignment = Alignment.CenterVertically) {
        Box(Modifier.size(6.dp).clip(CircleShape).background(dot))
        Spacer(Modifier.width(6.dp))
        Text(text, fontSize = 12.sp, fontFamily = ArkSansFamily, color = p.textSecondary, maxLines = 1, overflow = TextOverflow.Ellipsis)
    }
}

@Composable
private fun CardShell(icon: ImageVector, tint: Color, title: String, subtitle: String?, body: @Composable () -> Unit = {}) {
    val p = ArkColors.current
    val shape = RoundedCornerShape(18.dp)
    Column(
        verticalArrangement = Arrangement.spacedBy(10.dp),
        modifier = Modifier.widthIn(max = 320.dp).fillMaxWidth().clip(shape).background(p.surface).border(0.8.dp, p.hairline, shape).padding(12.dp)
    ) {
        Row(verticalAlignment = Alignment.CenterVertically) {
            Box(Modifier.size(36.dp).clip(RoundedCornerShape(10.dp)).background(tint.copy(alpha = 0.14f)), contentAlignment = Alignment.Center) {
                Icon(icon, null, tint = tint, modifier = Modifier.size(20.dp))
            }
            Spacer(Modifier.width(10.dp))
            Column(Modifier.weight(1f)) {
                Text(title, fontSize = 14.sp, fontWeight = FontWeight.SemiBold, fontFamily = ArkSansFamily, color = p.textPrimary, maxLines = 2, overflow = TextOverflow.Ellipsis)
                if (!subtitle.isNullOrBlank()) {
                    Text(subtitle, fontSize = 12.sp, fontFamily = ArkSansFamily, color = p.textSecondary, maxLines = 1, overflow = TextOverflow.Ellipsis)
                }
            }
        }
        body()
    }
}

/** Progress card: read only, the live view is on the computer. */
@Composable
internal fun ProgressCardView(card: SyncedCard) {
    val p = ArkColors.current
    CardShell(Icons.Rounded.Language, p.accent, card.title, listOfNotNull(card.status, card.subtitle).joinToString(" · ").ifBlank { null }) {
        Row(verticalAlignment = Alignment.CenterVertically) {
            Icon(Icons.Rounded.Computer, null, tint = p.textTertiary, modifier = Modifier.size(16.dp))
            Spacer(Modifier.width(6.dp))
            Text("实时画面只在电脑上看", fontSize = 12.sp, fontFamily = ArkSansFamily, color = p.textSecondary)
        }
    }
}

/** An approval answered on either side, folded to one line with where it was answered. */
@Composable
internal fun ApprovalResultCard(record: InteractionRecord) {
    val p = ArkColors.current
    val allowed = record.answer.startsWith("allow")
    val title = decisionLabel(record.answer) + (record.label?.let { "：$it" } ?: "")
    CardShell(Icons.Rounded.Shield, if (allowed) p.emerald else p.rose, title, "${sourceLabel(record)} · ${clockOf(record.at)}")
}

/** Pending approval (allow once / always / deny) plus recent answers, above the messages. */
@Composable
internal fun ChatApprovalsBlock(pending: List<PendingApprovalItem>, answered: List<InteractionRecord>, onDecide: (PendingApprovalItem, String) -> Unit) {
    if (pending.isEmpty() && answered.isEmpty()) return
    Column(verticalArrangement = Arrangement.spacedBy(6.dp), modifier = Modifier.padding(horizontal = 14.dp, vertical = 4.dp)) {
        answered.forEach { ApprovalResultCard(it) }
        pending.forEach { item -> InlineApprovalCard(item = item, onDecide = { onDecide(item, it) }) }
    }
}

/** Replaces the composer while a past session is open: reading only, the desktop stays where it is. */
@Composable
internal fun PastSessionBar(title: String, onBack: () -> Unit) {
    val p = ArkColors.current
    Row(
        verticalAlignment = Alignment.CenterVertically,
        modifier = Modifier.fillMaxWidth().background(p.surface).padding(horizontal = 14.dp, vertical = 10.dp)
    ) {
        Icon(Icons.Rounded.History, null, tint = p.textTertiary, modifier = Modifier.size(18.dp))
        Spacer(Modifier.width(8.dp))
        Column(Modifier.weight(1f)) {
            Text("在看历史会话「$title」", fontSize = 13.sp, fontFamily = ArkSansFamily, color = p.textPrimary, maxLines = 1, overflow = TextOverflow.Ellipsis)
            Text("只能看；电脑仍停在当前会话", fontSize = 11.sp, fontFamily = ArkSansFamily, color = p.textTertiary, maxLines = 1)
        }
        Row(
            verticalAlignment = Alignment.CenterVertically,
            modifier = Modifier.clip(CircleShape).background(p.ink).clickable(onClick = onBack).padding(start = 8.dp, end = 12.dp, top = 6.dp, bottom = 6.dp)
        ) {
            Icon(Icons.AutoMirrored.Rounded.KeyboardArrowLeft, null, tint = p.onInk, modifier = Modifier.size(16.dp))
            Text("回到当前会话", fontSize = 12.5.sp, fontWeight = FontWeight.Medium, fontFamily = ArkSansFamily, color = p.onInk)
        }
    }
}
