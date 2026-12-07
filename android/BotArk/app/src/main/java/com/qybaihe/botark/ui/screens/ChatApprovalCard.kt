package com.qybaihe.botark.ui.screens

import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.rounded.Shield
import androidx.compose.material3.Icon
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.draw.shadow
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.qybaihe.botark.model.PendingApprovalItem
import com.qybaihe.botark.ui.theme.ArkColors
import com.qybaihe.botark.ui.theme.ArkMonoFamily
import com.qybaihe.botark.ui.theme.ArkSansFamily

// Moved out of ChatScreen.kt (#92).

@Composable
internal fun InlineApprovalCard(
    item: PendingApprovalItem,
    onDecide: (String) -> Unit
) {
    val palette = ArkColors.current
    val shape = RoundedCornerShape(16.dp)

    Column(
        verticalArrangement = Arrangement.spacedBy(8.dp),
        modifier = Modifier
            .fillMaxWidth()
            .shadow(6.dp, shape, ambientColor = palette.amber.copy(alpha = 0.14f))
            .clip(shape)
            .background(palette.surface)
            .border(1.dp, palette.amber.copy(alpha = 0.45f), shape)
            .padding(12.dp)
    ) {
        Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(6.dp)) {
            Icon(Icons.Rounded.Shield, contentDescription = null, tint = palette.amber, modifier = Modifier.size(14.dp))
            Text(
                text = item.approval.title,
                fontSize = 12.5.sp,
                fontFamily = ArkSansFamily,
                fontWeight = FontWeight.SemiBold,
                color = palette.textPrimary,
                maxLines = 1,
                overflow = TextOverflow.Ellipsis
            )
        }
        if (!item.approval.detail.isNullOrBlank()) {
            Text(
                text = item.approval.detail,
                fontSize = 10.5.sp,
                lineHeight = 15.sp,
                fontFamily = ArkMonoFamily,
                color = palette.textSecondary,
                maxLines = 2,
                overflow = TextOverflow.Ellipsis
            )
        }
        Row(horizontalArrangement = Arrangement.spacedBy(7.dp), modifier = Modifier.fillMaxWidth()) {
            // #94: 允许一次 / 总是允许 / 拒绝; a desktop that lists its options decides which "always" is offered.
            val offered = item.approval.decisionOptions
            val always = when {
                offered == null || "allow_always" in offered -> "allow_always" to "总是允许"
                "allow_session" in offered -> "allow_session" to "本次会话"
                else -> null
            }
            ApprovalActionPill("允许一次", palette.ink, palette.onInk) { onDecide("allow_once") }
            always?.let { (kind, label) -> ApprovalActionPill(label, palette.subtleFill, palette.textPrimary) { onDecide(kind) } }
            Spacer(Modifier.weight(1f))
            ApprovalActionPill("拒绝", palette.rose.copy(alpha = 0.10f), palette.rose) { onDecide("deny") }
        }
    }
}

@Composable
fun ApprovalActionPill(label: String, fill: Color, fg: Color, onClick: () -> Unit) {
    Text(
        text = label,
        fontSize = 11.5.sp,
        fontFamily = ArkSansFamily,
        fontWeight = FontWeight.SemiBold,
        color = fg,
        modifier = Modifier
            .clip(CircleShape)
            .background(fill)
            .clickable(onClick = onClick)
            .padding(horizontal = 12.dp, vertical = 5.5.dp)
    )
}
