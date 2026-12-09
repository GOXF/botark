package com.qybaihe.botark.ui.screens

import androidx.compose.animation.AnimatedVisibility
import androidx.compose.animation.fadeOut
import androidx.compose.foundation.layout.padding
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.DisposableEffect
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberUpdatedState
import androidx.compose.runtime.setValue
import androidx.compose.runtime.staticCompositionLocalOf
import androidx.compose.ui.Modifier
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.qybaihe.botark.model.MobileOutboundAttachment
import com.qybaihe.botark.service.ChatDraft
import com.qybaihe.botark.service.ChatDraftStore
import com.qybaihe.botark.ui.theme.ArkColors
import com.qybaihe.botark.ui.theme.ArkSansFamily
import java.text.SimpleDateFormat
import java.util.Date
import java.util.Locale
import kotlinx.coroutines.delay

/** #93 draft store for the chat and the list rows; null in previews / screenshot tests (drafts off). */
val LocalChatDrafts = staticCompositionLocalOf<ChatDraftStore?> { null }

/**
 * Keeps one conversation's composer in [LocalChatDrafts]: restores it once on entry (calls [onRestore]),
 * saves 0.4 s after typing stops and again when the chat closes. Returns the restored draft's save time (ms), or null.
 */
@Composable
internal fun rememberDraftKeeper(
    botId: String,
    text: String,
    attachments: List<MobileOutboundAttachment>,
    onRestore: (ChatDraft) -> Unit
): Long? {
    val store = LocalChatDrafts.current ?: return null
    val all by store.drafts.collectAsState()
    var ready by remember(botId) { mutableStateOf(false) }
    var restoredAt by remember(botId) { mutableStateOf<Long?>(null) }
    val loaded = all != null
    LaunchedEffect(botId, loaded) {
        if (!loaded || ready) return@LaunchedEffect
        all?.get(botId)?.let { onRestore(it); restoredAt = it.savedAt }
        ready = true
    }
    val latestText by rememberUpdatedState(text)
    val latestAtts by rememberUpdatedState(attachments)
    fun saveIfChanged() {
        val old = store.drafts.value?.get(botId)
        if (old?.text.orEmpty() == latestText && (old?.attachments ?: emptyList()) == latestAtts) return
        store.put(ChatDraft(botId, latestText, latestAtts, System.currentTimeMillis()))
    }
    LaunchedEffect(botId, text, attachments, ready) {
        if (!ready) return@LaunchedEffect
        delay(400)
        saveIfChanged()
    }
    DisposableEffect(botId) { onDispose { if (ready) saveIfChanged() } }
    return restoredAt
}

/** 「草稿已恢复 · HH:MM 保存」 above the composer, fading out after 2 s (mock p93-4). */
@Composable
internal fun DraftRestoredHint(savedAt: Long?) {
    if (savedAt == null) return
    val p = ArkColors.current
    var visible by remember(savedAt) { mutableStateOf(true) }
    LaunchedEffect(savedAt) { delay(2000); visible = false }
    val time = remember(savedAt) { SimpleDateFormat("HH:mm", Locale.getDefault()).format(Date(savedAt)) }
    AnimatedVisibility(visible = visible, exit = fadeOut()) {
        Text(
            "草稿已恢复 · $time 保存", fontSize = 11.sp, fontFamily = ArkSansFamily, color = p.textTertiary,
            modifier = Modifier.padding(start = 18.dp, top = 2.dp, bottom = 2.dp)
        )
    }
}
