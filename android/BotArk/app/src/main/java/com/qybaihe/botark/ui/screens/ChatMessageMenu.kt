package com.qybaihe.botark.ui.screens

import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.interaction.MutableInteractionSource
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.runtime.Composable
import androidx.compose.runtime.remember
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.unit.dp
import androidx.compose.ui.window.Dialog
import androidx.compose.ui.window.DialogProperties
import com.qybaihe.botark.model.MessageAction
import com.qybaihe.botark.model.SyncedMessage
import com.qybaihe.botark.ui.components.MessageActionMenu

/** #92: dimmed screen, the pressed bubble, and its menu under it (left for bots, right for you). */
@Composable
fun MessageMenuOverlay(
    message: SyncedMessage,
    actions: List<MessageAction>,
    quoteWho: String?,
    onPick: (MessageAction) -> Unit,
    onDismiss: () -> Unit
) {
    Box(
        contentAlignment = Alignment.Center,
        modifier = Modifier
            .fillMaxSize()
            .background(Color.Black.copy(alpha = 0.40f))
            .clickable(interactionSource = remember { MutableInteractionSource() }, indication = null, onClick = onDismiss)
            .padding(horizontal = 14.dp, vertical = 64.dp)
    ) {
        Column(verticalArrangement = Arrangement.spacedBy(10.dp), modifier = Modifier.fillMaxWidth()) {
            MessageBubbleRow(message, onOpenImage = {}, onOpenVideo = {}, quoteWho = quoteWho)
            Row(Modifier.fillMaxWidth(), horizontalArrangement = if (message.isUser) Arrangement.End else Arrangement.Start) {
                MessageActionMenu(actions, onPick = onPick)
            }
        }
    }
}

@Composable
internal fun MessageMenuDialog(
    message: SyncedMessage,
    actions: List<MessageAction>,
    quoteWho: String?,
    onPick: (MessageAction) -> Unit,
    onDismiss: () -> Unit
) {
    Dialog(onDismissRequest = onDismiss, properties = DialogProperties(usePlatformDefaultWidth = false)) {
        MessageMenuOverlay(message, actions, quoteWho, onPick, onDismiss)
    }
}
