package com.qybaihe.botark.ui.screens

import android.content.Intent
import android.speech.RecognizerIntent
import com.qybaihe.botark.tr
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.PickVisualMediaRequest
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.imePadding
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.lazy.rememberLazyListState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.setValue
import androidx.compose.runtime.derivedStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.snapshotFlow
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.ImageBitmap
import androidx.compose.ui.platform.LocalClipboardManager
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.text.AnnotatedString
import androidx.compose.ui.text.TextRange
import androidx.compose.ui.text.input.TextFieldValue
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.IntOffset
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.compose.ui.window.Popup
import com.qybaihe.botark.model.MessageAction
import com.qybaihe.botark.model.MobileOutboundAttachment
import com.qybaihe.botark.model.PendingApprovalItem
import com.qybaihe.botark.model.ReplyDraft
import com.qybaihe.botark.model.SyncedBot
import com.qybaihe.botark.model.SyncedMessage
import com.qybaihe.botark.model.SyncedPromptTemplate
import com.qybaihe.botark.model.TranscriptExportApiResponse
import com.qybaihe.botark.model.filterPromptTemplates
import com.qybaihe.botark.model.parseSlashQuery
import com.qybaihe.botark.service.TranscriptShare
import com.qybaihe.botark.ui.components.PendingTemplateFill
import com.qybaihe.botark.ui.components.PromptTemplateFillDialog
import com.qybaihe.botark.ui.components.PromptTemplateSlashPopup
import com.qybaihe.botark.ui.components.buildTemplateInsertion
import com.qybaihe.botark.ui.components.resolveTemplateVariables
import com.qybaihe.botark.model.findHits
import com.qybaihe.botark.model.menuActions
import com.qybaihe.botark.model.shouldFold
import com.qybaihe.botark.model.stepHit
import com.qybaihe.botark.service.SavedExport
import com.qybaihe.botark.service.openExport
import com.qybaihe.botark.service.shareExport
import com.qybaihe.botark.ui.markdown.searchableText
import com.qybaihe.botark.model.quoteAuthor
import com.qybaihe.botark.model.quoteSnippet
import com.qybaihe.botark.ui.components.BotAvatar
import com.qybaihe.botark.ui.components.PillToast
import com.qybaihe.botark.ui.components.PlatformBadgePill
import com.qybaihe.botark.ui.components.RecalledNotice
import com.qybaihe.botark.ui.components.openChatFile
import com.qybaihe.botark.ui.components.openChatLink
import com.qybaihe.botark.ui.theme.ArkColors
import com.qybaihe.botark.viewmodel.BotArkUiState
import com.qybaihe.botark.viewmodel.SessionsController
import java.io.File
import java.util.Locale
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.delay
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext

// Upstream's MAX_IMAGE_RAW_BYTES / capped reads live in ChatAttachments.kt (GOXF split, #92).

@Composable
fun ChatScreen(
    state: BotArkUiState,
    botId: String,
    onBack: () -> Unit,
    onSend: (SyncedBot, String, List<MobileOutboundAttachment>, ReplyDraft?) -> Unit,
    onStop: (SyncedBot) -> Unit,
    onNewSession: (SyncedBot) -> Unit,
    onDecideApproval: (PendingApprovalItem, String) -> Unit,
    canRetry: (SyncedMessage) -> Boolean = { false },
    onRetry: (SyncedBot, SyncedMessage) -> Unit = { _, _ -> },
    canResend: (SyncedMessage) -> Boolean = { false },
    onResend: (SyncedBot, SyncedMessage) -> Unit = { _, _ -> },
    canRecall: (SyncedMessage) -> Boolean = { false },
    onRecall: (SyncedBot, SyncedMessage) -> Unit = { _, _ -> },
    /** #94 past sessions + option buttons; null: not wired (previews). */
    sessions: SessionsController? = null,
    /** Upstream #311: desktop transcript export (botId, "md"/"json", result). */
    onExportTranscript: (String, String, (Result<TranscriptExportApiResponse>) -> Unit) -> Unit = { _, _, _ -> }
) {
    val palette = ArkColors.current
    val context = LocalContext.current
    val scope = rememberCoroutineScope()
    val bot = state.snapshot.bots.firstOrNull { it.id == botId }
    if (bot == null) {
        Box(Modifier.fillMaxSize().background(palette.canvas), contentAlignment = Alignment.Center) {
            Text(tr("智能体已移除"), fontSize = 14.sp, color = palette.textSecondary)
        }
        return
    }

    val sv = chatSessionsView(sessions, state, bot)
    var sheetOpen by remember(botId) { mutableStateOf(false) }
    val messages = sv?.viewing?.messages ?: state.snapshot.messages[botId].orEmpty()
    val botApprovals = state.pendingApprovals.filter { it.accountId == bot.activeAccountId }
    val isTyping = state.typingByBotId[bot.id] == true
    val canSend = state.canSend(bot)
    val canAttach = state.connectionState.isDesktopReachable
    // Upstream #311: transcript export comes from the desktop (not standalone / direct bots).
    val isDesktopBot = !bot.isStandaloneWeb && !bot.id.startsWith("bot_and_") && state.directCredential(bot) == null
    val canExport = isDesktopBot && state.connectionState.isDesktopReachable
    val botStatus = state.status(bot)
    // TextFieldValue (upstream #311) so the slash template popup sees the caret and IME composition.
    var draft by remember(botId) { mutableStateOf(TextFieldValue("")) }
    var pendingAttachments by remember(botId) { mutableStateOf<List<MobileOutboundAttachment>>(emptyList()) }
    var pendingTemplateFill by remember(botId) { mutableStateOf<PendingTemplateFill?>(null) }
    // #93 draft kept per conversation, long-message fold, in-chat search, export.
    val restoredAt = rememberDraftKeeper(botId, draft.text, pendingAttachments) {
        draft = TextFieldValue(it.text, TextRange(it.text.length)); pendingAttachments = it.attachments
    }
    var expanded by remember(botId) { mutableStateOf(emptySet<String>()) }
    var searching by remember(botId) { mutableStateOf(false) }
    var query by remember(botId) { mutableStateOf("") }
    var currentHit by remember(botId) { mutableStateOf(-1) }
    var exportOpen by remember(botId) { mutableStateOf(false) }
    var exported by remember(botId) { mutableStateOf<Triple<SavedExport, Int, String>?>(null) }
    var attachError by remember(botId) { mutableStateOf<String?>(null) }
    var previewImage by remember { mutableStateOf<ImageBitmap?>(null) }
    var previewVideoFile by remember { mutableStateOf<File?>(null) }
    val listState = rememberLazyListState()
    val clipboard = LocalClipboardManager.current
    var reply by remember(botId) { mutableStateOf<ReplyDraft?>(null) }
    var menuFor by remember(botId) { mutableStateOf<SyncedMessage?>(null) }
    var attachMenuOpen by remember(botId) { mutableStateOf(false) }
    var toast by remember { mutableStateOf<String?>(null) }
    LaunchedEffect(toast) {
        if (toast != null) { delay(2000); toast = null }
    }
    val copy: (String) -> Unit = { text ->
        clipboard.setText(AnnotatedString(text))
        toast = tr("已复制")
    }
    val whoFor: (SyncedMessage) -> String = { m -> quoteAuthor(messages, m.replyToId, bot.name) }

    // Upstream #311 prompt templates. IME composition safe: never open or filter the slash popup while a
    // CJK composition is active.
    val slashQuery = remember(draft, canSend) {
        if (!canSend || draft.composition != null || !draft.selection.collapsed) {
            null
        } else {
            parseSlashQuery(draft.text, draft.selection.start)
        }
    }
    val templateMatches = remember(slashQuery, state.promptTemplates) {
        val query = slashQuery ?: return@remember emptyList()
        filterPromptTemplates(state.promptTemplates, query.query, limit = 6)
    }
    val insertTemplate: (SyncedPromptTemplate, Map<String, String>) -> Unit = { template, values ->
        val slash = slashQuery
        if (slash != null) {
            val insertion = buildTemplateInsertion(context, template, slash, draft.text, values, bot.name)
            draft = TextFieldValue(text = insertion.text, selection = TextRange(insertion.caret))
        }
    }

    // Upstream #311 desktop export (Markdown / JSON → system share, or copy as Markdown); GOXF shows the
    // outcome with its pill toast instead of a snackbar.
    val handleDesktopExport: (String, Boolean) -> Unit = { format, copyOnly ->
        onExportTranscript(bot.id, format) { result ->
            result.onSuccess { export ->
                if (copyOnly) {
                    TranscriptShare.copyToClipboard(context, bot.name, export.content)
                    toast = if (export.truncated) tr("已复制 Markdown（内容已截断）") else tr("已复制 Markdown")
                } else {
                    scope.launch {
                        val file = withContext(Dispatchers.IO) {
                            runCatching { TranscriptShare.writeExportFile(context, export, bot.id) }
                        }
                        file.onSuccess { f ->
                            runCatching { TranscriptShare.shareExportFile(context, f, export.mimeType) }
                                .onFailure { toast = tr("无法打开系统分享面板") }
                            if (export.truncated) toast = tr("内容较长，已截断导出")
                        }.onFailure {
                            toast = tr("导出对话失败")
                        }
                    }
                }
            }.onFailure { err ->
                toast = err.message ?: tr("导出对话失败")
            }
        }
    }

    val filePicker = rememberLauncherForActivityResult(ActivityResultContracts.OpenDocument()) { uri ->
        if (uri == null) return@rememberLauncherForActivityResult
        attachError = null
        scope.launch {
            val res = withContext(Dispatchers.IO) { encodeFileUri(context, uri) }
            res.onSuccess { pendingAttachments = (pendingAttachments + it).take(4) }
            res.onFailure { attachError = it.message ?: tr("无法读取文件") }
        }
    }

    // Upstream #202: voice input through the system speech recognizer, appended to the draft.
    val voiceLauncher = rememberLauncherForActivityResult(
        contract = ActivityResultContracts.StartActivityForResult()
    ) { result ->
        val spoken = result.data?.getStringArrayListExtra(RecognizerIntent.EXTRA_RESULTS)?.firstOrNull()?.trim()
        if (!spoken.isNullOrEmpty()) {
            val current = draft.text
            val next = if (current.isBlank()) spoken else current.trimEnd() + " " + spoken
            draft = TextFieldValue(text = next, selection = TextRange(next.length))
        }
    }

    val mediaPicker = rememberLauncherForActivityResult(
        contract = ActivityResultContracts.PickMultipleVisualMedia(4)
    ) { uris ->
        if (uris.isEmpty()) return@rememberLauncherForActivityResult
        attachError = null
        scope.launch {
            val loaded = mutableListOf<MobileOutboundAttachment>()
            var errorMsg: String? = null
            withContext(Dispatchers.IO) {
                for (uri in uris) {
                    val res = encodeVisualUri(context, uri)
                    res.onSuccess { loaded.add(it) }
                    res.onFailure { errorMsg = it.message ?: tr("无法读取附件") }
                }
            }
            if (loaded.isNotEmpty()) {
                pendingAttachments = (pendingAttachments + loaded).take(4)
            }
            if (errorMsg != null) {
                attachError = errorMsg
            }
        }
    }

    val q = if (searching) query.trim() else ""
    val hits = remember(messages, q) { findHits(messages, q) { searchableText(it.text, it.isUser) } }
    LaunchedEffect(q) { currentHit = if (hits.isEmpty()) -1 else 0 }
    val focusHit = hits.getOrNull(currentHit)
    LaunchedEffect(focusHit) {
        val h = focusHit ?: return@LaunchedEffect
        if (shouldFold(messages[h.messageIndex].text)) expanded = expanded + h.messageId
        listState.animateScrollToItem(h.messageIndex)
    }
    // The opened long message whose top has scrolled above the list: 「收起这条长消息」 floats for it.
    val collapseTarget by remember(listState) {
        derivedStateOf { listState.layoutInfo.visibleItemsInfo.firstOrNull { it.offset < 0 && (it.key as? String) in expanded } }
    }
    LaunchedEffect(exported) { if (exported != null) { delay(10_000); exported = null } }

    LaunchedEffect(sv?.ui?.error) { sv?.ui?.error?.let { toast = it; sessions?.clearError() } }
    // #94: at the top of a past session, fetch the page before it.
    LaunchedEffect(sv?.viewing?.sessionId) {
        var settled = false // the first reading is the initial layout, not the user scrolling up
        if (sv?.viewing != null) snapshotFlow { listState.firstVisibleItemIndex == 0 }.collect { top ->
            if (top && settled) sessions?.loadOlder(botId)
            settled = true
        }
    }

    LaunchedEffect(messages.lastOrNull()?.id, messages.lastOrNull()?.text, messages.lastOrNull()?.media?.size, isTyping) {
        if (messages.isNotEmpty() && !searching) {
            listState.animateScrollToItem(messages.lastIndex)
        }
    }

    Column(
        modifier = Modifier
            .fillMaxSize()
            .background(palette.canvas)
            .imePadding()
    ) {
        if (searching) {
            ChatSearchBar(
                query = query, onQueryChange = { query = it }, current = currentHit, total = hits.size,
                onPrev = { currentHit = stepHit(currentHit, hits.size, forward = false) },
                onNext = { currentHit = stepHit(currentHit, hits.size, forward = true) },
                onCancel = { searching = false; query = "" }
            )
        } else {
            ChatTopBar(
                bot = bot, status = botStatus, transportLabel = state.shortTransportLabel(bot), canSend = canSend,
                onBack = onBack, onNewSession = { onNewSession(bot) },
                onSearch = { searching = true }, onExport = { exportOpen = true },
                sessionTitle = sv?.title, onOpenSessions = if (sv?.supported == true) ({ sheetOpen = true }) else null,
                onDesktopExport = if (isDesktopBot) handleDesktopExport else null,
                desktopExportEnabled = canExport,
                desktopExportBusy = state.exportingTranscript
            )
        }

        // Floating editorial approval card(s); #94 answered ones fold to one line with their source.
        ChatApprovalsBlock(botApprovals, answeredApprovals(sv, bot.activeAccountId, botApprovals), onDecideApproval)

        // Messages canvas
        Box(Modifier.weight(1f)) {
        LazyColumn(
            state = listState,
            contentPadding = PaddingValues(horizontal = 14.dp, vertical = 10.dp),
            verticalArrangement = Arrangement.spacedBy(12.dp),
            modifier = Modifier.fillMaxSize()
        ) {
            if (messages.isEmpty()) {
                item {
                    Column(
                        horizontalAlignment = Alignment.CenterHorizontally,
                        verticalArrangement = Arrangement.spacedBy(8.dp),
                        modifier = Modifier
                            .fillMaxWidth()
                            .padding(top = 72.dp)
                    ) {
                        BotAvatar(bot = bot, status = botStatus, size = 52.dp)
                        Text(bot.name, fontSize = 15.sp, fontWeight = FontWeight.SemiBold, color = palette.textPrimary)
                        PlatformBadgePill(bot.platformId)
                    }
                }
            } else {
                items(messages, key = { it.id }) { msg ->
                    if (msg.recalled) RecalledNotice() else Column { MessageBubbleRow(
                        message = msg,
                        onOpenImage = { previewImage = it },
                        onOpenVideo = { part ->
                            scope.launch {
                                val file = withContext(Dispatchers.IO) { materializeVideoFile(context, part) }
                                if (file != null) {
                                    previewVideoFile = file
                                } else {
                                    attachError = tr("视频正在同步，请稍候重试")
                                }
                            }
                        },
                        onOpenFile = { part ->
                            scope.launch {
                                withContext(Dispatchers.IO) { openChatFile(context, part) }?.let { attachError = it }
                            }
                        },
                        onOpenLink = { url -> if (!openChatLink(context, url)) attachError = "打不开这个链接" },
                        onRetry = if (canRetry(msg)) ({ onRetry(bot, msg) }) else null,
                        onLongPress = { menuFor = msg },
                        quoteWho = whoFor(msg),
                        onCopyCode = copy,
                        expanded = msg.id in expanded,
                        onToggleFold = { expanded = if (msg.id in expanded) expanded - msg.id else expanded + msg.id },
                        searchQuery = q,
                        strongHit = focusHit?.takeIf { it.messageId == msg.id }?.occurrence ?: -1,
                        focused = focusHit?.messageId == msg.id
                    ); MessageExtras(msg, bot.id, sv, sessions) }
                }
            }

            if (isTyping) {
                item(key = "typing") {
                    Text(
                        text = tr("正在生成..."),
                        fontSize = 12.sp,
                        color = palette.textSecondary,
                        modifier = Modifier
                            .clip(CircleShape)
                            .background(palette.surface)
                            .border(0.8.dp, palette.hairline, CircleShape)
                            .padding(horizontal = 12.dp, vertical = 8.dp)
                    )
                }
            }
        }

        collapseTarget?.let { item ->
            FloatingCollapse(
                onClick = {
                    expanded = expanded - (item.key as String)
                    scope.launch { listState.scrollToItem(item.index) }
                },
                modifier = Modifier.align(Alignment.TopCenter).padding(top = 8.dp)
            )
        }
        }

        exported?.let { (saved, n, md) ->
            ExportDoneCard(
                saved, n,
                onOpen = { openExport(context, saved)?.let { attachError = it } },
                onShare = { shareExport(context, saved, md) },
                modifier = Modifier.padding(horizontal = 14.dp, vertical = 4.dp)
            )
        }
        DraftRestoredHint(restoredAt)
        val past = sv?.viewing
        if (past == null && slashQuery != null && templateMatches.isNotEmpty()) {
            val slash = slashQuery
            PromptTemplateSlashPopup(
                templates = templateMatches,
                onPick = { template ->
                    val variables = resolveTemplateVariables(template)
                    if (variables.isEmpty()) {
                        insertTemplate(template, emptyMap())
                    } else {
                        pendingTemplateFill = PendingTemplateFill(
                            template = template,
                            slash = slash,
                            baseText = draft.text,
                            variables = variables
                        )
                    }
                },
                modifier = Modifier
                    .padding(horizontal = 14.dp)
                    .padding(bottom = 4.dp)
            )
        }
        if (past != null) PastSessionBar(past.title) { sessions?.leave(bot.id) } else ChatComposer(
            bot = bot,
            draft = draft.text,
            onDraftChange = { draft = TextFieldValue(it, TextRange(it.length)) },
            draftValue = draft,
            onDraftValueChange = { draft = it },
            canSend = canSend,
            canAttach = canAttach,
            isTyping = isTyping,
            reply = reply,
            onCancelReply = { reply = null },
            pendingAttachments = pendingAttachments,
            onRemoveAttachment = { idx -> pendingAttachments = pendingAttachments.filterIndexed { i, _ -> i != idx } },
            attachError = attachError,
            attachMenuOpen = attachMenuOpen,
            onAttachClick = {
                if (!canAttach) attachError = "发送附件请先连接电脑端" else { attachError = null; attachMenuOpen = !attachMenuOpen }
            },
            onPickMedia = {
                attachMenuOpen = false
                mediaPicker.launch(PickVisualMediaRequest(ActivityResultContracts.PickVisualMedia.ImageAndVideo))
            },
            onPickFile = {
                attachMenuOpen = false
                filePicker.launch(arrayOf("*/*"))
            },
            onStop = { onStop(bot) },
            onSend = {
                val t = draft.text.trim()
                val atts = pendingAttachments
                val quote = reply
                draft = TextFieldValue("")
                pendingAttachments = emptyList()
                reply = null
                attachError = null
                onSend(bot, t, atts, quote)
            },
            onVoice = {
                val intent = Intent(RecognizerIntent.ACTION_RECOGNIZE_SPEECH).apply {
                    putExtra(RecognizerIntent.EXTRA_LANGUAGE_MODEL, RecognizerIntent.LANGUAGE_MODEL_FREE_FORM)
                    putExtra(RecognizerIntent.EXTRA_LANGUAGE, Locale.getDefault().toLanguageTag())
                    putExtra(RecognizerIntent.EXTRA_PROMPT, tr("语音输入"))
                }
                runCatching { voiceLauncher.launch(intent) }.onFailure { attachError = it.message }
            }
        )
    }

    pendingTemplateFill?.let { fill ->
        PromptTemplateFillDialog(
            template = fill.template,
            variables = fill.variables,
            onDismiss = { pendingTemplateFill = null },
            onInsert = { values ->
                pendingTemplateFill = null
                // Only insert if the draft has not changed while the fill dialog was open.
                if (draft.text == fill.baseText) {
                    val insertion = buildTemplateInsertion(
                        context, fill.template, fill.slash, fill.baseText, values, bot.name
                    )
                    draft = TextFieldValue(text = insertion.text, selection = TextRange(insertion.caret))
                }
            }
        )
    }

    if (sheetOpen && sv != null && sessions != null) {
        ChatSessionsSheet(sessions, sv, bot, canNew = canSend && bot.platformId.supportsQuickNewSession, onNew = { onNewSession(bot) }, onDismiss = { sheetOpen = false })
    }

    ChatMediaPreview(previewImage, previewVideoFile, { previewImage = null }, { previewVideoFile = null })

    menuFor?.let { m ->
        MessageMenuDialog(
            message = m,
            actions = menuActions(m, canResend = canResend(m), canRecall = canRecall(m)),
            quoteWho = whoFor(m),
            onDismiss = { menuFor = null },
            onPick = { action ->
                menuFor = null
                when (action) {
                    MessageAction.COPY -> copy(m.text)
                    MessageAction.QUOTE -> reply = ReplyDraft(m.id, if (m.isUser) "你" else bot.name, quoteSnippet(m.text))
                    MessageAction.RESEND -> onResend(bot, m)
                    MessageAction.RECALL -> {
                        onRecall(bot, m)
                        draft = TextFieldValue(m.text, TextRange(m.text.length))
                    }
                }
            }
        )
    }

    if (exportOpen) {
        ChatExportSheet(
            botName = bot.name, messages = messages,
            onDismiss = { exportOpen = false },
            onSaved = { saved, n, md -> exportOpen = false; exported = Triple(saved, n, md); toast = "已导出 $n 条" },
            onError = { attachError = it }
        )
    }

    toast?.let { text ->
        Popup(alignment = Alignment.BottomCenter, offset = IntOffset(0, -220)) { PillToast(text) }
    }
}
