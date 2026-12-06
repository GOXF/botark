package com.qybaihe.botark.ui.screens

import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.lazy.rememberLazyListState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.BasicTextField
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.rounded.Add
import androidx.compose.material.icons.rounded.Check
import androidx.compose.material.icons.rounded.Search
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.Icon
import androidx.compose.material3.ModalBottomSheet
import androidx.compose.material3.Text
import androidx.compose.material3.rememberModalBottomSheetState
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.derivedStateOf
import androidx.compose.runtime.getValue
import androidx.compose.runtime.remember
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.SolidColor
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.qybaihe.botark.model.SessionSummary
import com.qybaihe.botark.model.groupSessions
import com.qybaihe.botark.ui.theme.ArkColors
import com.qybaihe.botark.ui.theme.ArkSansFamily
import java.text.SimpleDateFormat
import java.util.Calendar
import java.util.Date
import java.util.Locale

/** #94 history sheet (mock p94-2): search titles, 新会话, 今天 / 昨天 / 更早, current one marked. */
@OptIn(ExperimentalMaterial3Api::class)
@Composable
internal fun SessionSwitcherSheet(
    botName: String,
    sessions: List<SessionSummary>,
    total: Int,
    currentId: String?,
    query: String,
    loading: Boolean,
    hasMore: Boolean,
    canNew: Boolean,
    onQuery: (String) -> Unit,
    onNew: () -> Unit,
    onOpen: (SessionSummary) -> Unit,
    onLoadMore: () -> Unit,
    onDismiss: () -> Unit
) {
    ModalBottomSheet(onDismissRequest = onDismiss, sheetState = rememberModalBottomSheetState(skipPartiallyExpanded = true), containerColor = ArkColors.current.surface) {
        SessionSwitcherContent(botName, sessions, total, currentId, query, loading, hasMore, canNew, onQuery, onNew, onOpen, onLoadMore)
    }
}

/** The sheet body, separate so Paparazzi can draw it (it does not draw ModalBottomSheet windows). */
@Composable
internal fun SessionSwitcherContent(
    botName: String,
    sessions: List<SessionSummary>,
    total: Int,
    currentId: String?,
    query: String,
    loading: Boolean,
    hasMore: Boolean,
    canNew: Boolean,
    onQuery: (String) -> Unit,
    onNew: () -> Unit,
    onOpen: (SessionSummary) -> Unit,
    onLoadMore: () -> Unit,
    nowMs: Long = System.currentTimeMillis()
) {
    val p = ArkColors.current
    val listState = rememberLazyListState()
    val nearEnd by remember(listState) {
        derivedStateOf { listState.layoutInfo.visibleItemsInfo.lastOrNull()?.index?.let { it >= listState.layoutInfo.totalItemsCount - 2 } == true }
    }
    LaunchedEffect(nearEnd, hasMore, loading) { if (nearEnd && hasMore && !loading) onLoadMore() }
    val groups = remember(sessions, nowMs) { groupSessions(sessions, nowMs) }
    Column(Modifier.padding(start = 12.dp, end = 12.dp, bottom = 14.dp)) {
        Row(verticalAlignment = Alignment.CenterVertically, modifier = Modifier.fillMaxWidth().padding(start = 12.dp, end = 4.dp, top = 4.dp, bottom = 10.dp)) {
            Column(Modifier.weight(1f)) {
                Text("历史会话", fontSize = 17.sp, fontWeight = FontWeight.SemiBold, fontFamily = ArkSansFamily, color = p.textPrimary)
                Text("$botName · 共 $total 个，来自电脑", fontSize = 12.sp, fontFamily = ArkSansFamily, color = p.textSecondary, maxLines = 1, overflow = TextOverflow.Ellipsis)
            }
            if (canNew) {
                Row(
                    verticalAlignment = Alignment.CenterVertically,
                    modifier = Modifier.clip(CircleShape).background(p.ink).clickable(onClick = onNew).padding(start = 10.dp, end = 14.dp, top = 7.dp, bottom = 7.dp)
                ) {
                    Icon(Icons.Rounded.Add, null, tint = p.onInk, modifier = Modifier.size(16.dp))
                    Spacer(Modifier.width(4.dp))
                    Text("新会话", fontSize = 13.sp, fontWeight = FontWeight.Medium, fontFamily = ArkSansFamily, color = p.onInk)
                }
            }
        }
        Row(
            verticalAlignment = Alignment.CenterVertically,
            modifier = Modifier.fillMaxWidth().padding(horizontal = 4.dp).clip(CircleShape).background(p.subtleFill).padding(horizontal = 12.dp, vertical = 9.dp)
        ) {
            Icon(Icons.Rounded.Search, null, tint = p.textTertiary, modifier = Modifier.size(18.dp))
            Spacer(Modifier.width(8.dp))
            Box(Modifier.weight(1f)) {
                if (query.isEmpty()) Text("搜标题", fontSize = 14.sp, fontFamily = ArkSansFamily, color = p.textTertiary)
                BasicTextField(
                    value = query, onValueChange = onQuery, singleLine = true,
                    textStyle = TextStyle(fontSize = 14.sp, fontFamily = ArkSansFamily, color = p.textPrimary),
                    cursorBrush = SolidColor(p.accent), modifier = Modifier.fillMaxWidth()
                )
            }
        }
        LazyColumn(state = listState, modifier = Modifier.fillMaxWidth().heightIn(max = 520.dp)) {
            groups.forEach { (group, rows) ->
                item(key = "g-${group.name}") {
                    Text(group.label, fontSize = 12.sp, fontWeight = FontWeight.Medium, fontFamily = ArkSansFamily, color = p.textTertiary, modifier = Modifier.padding(start = 12.dp, top = 10.dp, bottom = 4.dp))
                }
                items(rows, key = { it.id }) { s ->
                    SessionRow(s, current = s.id == currentId, last = s == rows.last(), nowMs = nowMs) { onOpen(s) }
                }
            }
            item(key = "foot") {
                val text = when {
                    loading -> "正在从电脑读取…"
                    sessions.isEmpty() -> if (query.isBlank()) "电脑上还没有历史会话" else "没有标题含「$query」的会话"
                    hasMore -> "向上滑加载更早的会话"
                    else -> null
                }
                if (text != null) {
                    Text(text, fontSize = 12.sp, fontFamily = ArkSansFamily, color = p.textTertiary, modifier = Modifier.fillMaxWidth().padding(top = 10.dp), textAlign = androidx.compose.ui.text.style.TextAlign.Center)
                }
            }
        }
    }
}

@Composable
private fun SessionRow(s: SessionSummary, current: Boolean, last: Boolean, nowMs: Long, onClick: () -> Unit) {
    val p = ArkColors.current
    Column {
        Row(
            verticalAlignment = Alignment.CenterVertically,
            modifier = Modifier.fillMaxWidth().clip(RoundedCornerShape(14.dp))
                .background(if (current) p.accent.copy(alpha = 0.10f) else Color.Transparent)
                .clickable(onClick = onClick)
                .padding(horizontal = 12.dp, vertical = 10.dp)
        ) {
            Column(Modifier.weight(1f)) {
                Row(verticalAlignment = Alignment.CenterVertically) {
                    Row(Modifier.weight(1f), verticalAlignment = Alignment.CenterVertically) {
                        Text(s.title.ifBlank { "未命名会话" }, fontSize = 15.sp, fontWeight = FontWeight.SemiBold, fontFamily = ArkSansFamily, color = p.textPrimary, maxLines = 1, overflow = TextOverflow.Ellipsis, modifier = Modifier.weight(1f, fill = false))
                        if (current) {
                            Spacer(Modifier.width(6.dp))
                            Text("当前", fontSize = 11.sp, fontWeight = FontWeight.Medium, fontFamily = ArkSansFamily, color = p.accent, modifier = Modifier.clip(CircleShape).background(p.accent.copy(alpha = 0.12f)).padding(horizontal = 7.dp, vertical = 1.dp))
                        }
                    }
                    Spacer(Modifier.width(8.dp))
                    Text(sessionTime(s.updatedAt, nowMs), fontSize = 12.sp, fontFamily = ArkSansFamily, color = p.textTertiary, maxLines = 1)
                }
                if (!s.preview.isNullOrBlank()) {
                    Spacer(Modifier.height(2.dp))
                    Text(s.preview, fontSize = 13.sp, fontFamily = ArkSansFamily, color = p.textSecondary, maxLines = 1, overflow = TextOverflow.Ellipsis)
                }
                if (!current && (s.messageCount ?: 0) > 40) {
                    Spacer(Modifier.height(2.dp))
                    Text("记录较长 · 点开时从电脑拉取", fontSize = 11.sp, fontFamily = ArkSansFamily, color = p.textTertiary, maxLines = 1)
                }
            }
            if (current) {
                Spacer(Modifier.width(8.dp))
                Icon(Icons.Rounded.Check, "当前会话", tint = p.accent, modifier = Modifier.size(18.dp))
            }
        }
        if (!last) Box(Modifier.padding(horizontal = 12.dp).fillMaxWidth().height(0.8.dp).background(p.hairline))
    }
}

/** HH:mm today / yesterday, MM-dd earlier. Times below a day in ms (Hark lists no times) show nothing. */
private fun sessionTime(ms: Double, nowMs: Long): String {
    if (ms < 86_400_000) return ""
    val then = Calendar.getInstance().apply { timeInMillis = ms.toLong() }
    val now = Calendar.getInstance().apply { timeInMillis = nowMs }
    val recent = now.timeInMillis - then.timeInMillis < 2L * 86_400_000 && now.get(Calendar.YEAR) == then.get(Calendar.YEAR)
    return SimpleDateFormat(if (recent) "HH:mm" else "MM-dd", Locale.getDefault()).format(Date(ms.toLong()))
}
