package com.qybaihe.botark.ui.screens

import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.navigationBarsPadding
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.rounded.Description
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.Icon
import androidx.compose.material3.ModalBottomSheet
import androidx.compose.material3.Text
import androidx.compose.material3.rememberModalBottomSheetState
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.qybaihe.botark.model.ExportOptions
import com.qybaihe.botark.model.ExportRange
import com.qybaihe.botark.model.SyncedMessage
import com.qybaihe.botark.model.exportFileName
import com.qybaihe.botark.model.exportMarkdown
import com.qybaihe.botark.model.exportSelection
import com.qybaihe.botark.service.SavedExport
import com.qybaihe.botark.service.cacheExportForShare
import com.qybaihe.botark.service.saveExportToPhone
import com.qybaihe.botark.service.shareExport
import com.qybaihe.botark.ui.theme.ArkColors
import com.qybaihe.botark.ui.theme.ArkMonoFamily
import com.qybaihe.botark.ui.theme.ArkSansFamily
import java.time.Instant
import java.time.ZoneId
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext

private fun zoneLabel(zone: ZoneId) = if (zone.id == "Asia/Shanghai") "北京" else zone.id

/** #93 更多 → 导出会话 (mock p93-6): range, two switches, Markdown preview, 存到手机 / 分享…. */
@OptIn(ExperimentalMaterial3Api::class)
@Composable
internal fun ChatExportSheet(
    botName: String,
    messages: List<SyncedMessage>,
    onDismiss: () -> Unit,
    onSaved: (SavedExport, Int, String) -> Unit,
    onError: (String) -> Unit
) {
    val p = ArkColors.current
    val context = LocalContext.current
    val scope = rememberCoroutineScope()
    var options by remember { mutableStateOf(ExportOptions()) }
    val now = remember { Instant.now() }
    val zone = remember { ZoneId.systemDefault() }
    val counts = remember(messages) { ExportRange.entries.associateWith { exportSelection(messages, it, now, zone).size } }
    val markdown = remember(messages, options) { exportMarkdown(botName, messages, options, now, zone, zoneLabel(zone)) }
    val count = counts.getValue(options.range)
    val name = remember { exportFileName(botName, now, zone) }

    ModalBottomSheet(onDismissRequest = onDismiss, sheetState = rememberModalBottomSheetState(skipPartiallyExpanded = true), containerColor = p.surface) {
        Column(
            verticalArrangement = Arrangement.spacedBy(12.dp),
            modifier = Modifier.fillMaxWidth().navigationBarsPadding().padding(start = 18.dp, end = 18.dp, bottom = 18.dp)
        ) {
            Column {
                Text("导出会话", fontSize = 17.sp, fontWeight = FontWeight.SemiBold, fontFamily = ArkSansFamily, color = p.textPrimary)
                Text("$botName · 共 ${counts.getValue(ExportRange.ALL)} 条 · Markdown 文本", fontSize = 12.sp, fontFamily = ArkSansFamily, color = p.textSecondary)
            }
            val labels = listOf(
                ExportRange.ALL to "全部 ${counts.getValue(ExportRange.ALL)} 条",
                ExportRange.LAST_50 to "最近 50 条",
                ExportRange.TODAY to "今天 ${counts.getValue(ExportRange.TODAY)} 条"
            )
            Row(Modifier.fillMaxWidth().clip(CircleShape).background(p.subtleFill).padding(3.dp)) {
                labels.forEach { (r, label) ->
                    val on = r == options.range
                    Box(
                        Modifier.weight(1f).clip(CircleShape)
                            .then(if (on) Modifier.background(p.surface).border(0.8.dp, p.hairline, CircleShape) else Modifier)
                            .clickable { options = options.copy(range = r) }.padding(vertical = 7.dp),
                        contentAlignment = Alignment.Center
                    ) {
                        Text(label, fontSize = 13.sp, fontWeight = if (on) FontWeight.Medium else FontWeight.Normal, fontFamily = ArkSansFamily,
                            color = if (on) p.textPrimary else p.textSecondary, maxLines = 1)
                    }
                }
            }
            SwitchRow("带上时间", options.withTime) { options = options.copy(withTime = it) }
            SwitchRow("带上附件文件名", options.withFileNames) { options = options.copy(withFileNames = it) }
            Column(Modifier.fillMaxWidth().clip(RoundedCornerShape(10.dp)).background(p.subtleFill).padding(10.dp)) {
                markdown.lineSequence().take(7).forEach {
                    Text(it, fontSize = 11.sp, lineHeight = 15.sp, fontFamily = ArkMonoFamily, color = p.textSecondary, maxLines = 1, overflow = TextOverflow.Ellipsis)
                }
            }
            Row(horizontalArrangement = Arrangement.spacedBy(10.dp)) {
                SheetButton("存到手机", primary = false, enabled = count > 0, modifier = Modifier.weight(1f)) {
                    scope.launch {
                        runCatching { withContext(Dispatchers.IO) { saveExportToPhone(context, name, markdown) } }
                            .onSuccess { onSaved(it, count, markdown) }
                            .onFailure { onError("保存失败：${it.message ?: "未知原因"}") }
                    }
                }
                SheetButton("分享…", primary = true, enabled = count > 0, modifier = Modifier.weight(1f)) {
                    scope.launch {
                        runCatching { withContext(Dispatchers.IO) { cacheExportForShare(context, name, markdown) } }
                            .onSuccess { shareExport(context, it, markdown); onDismiss() }
                            .onFailure { onError("分享失败：${it.message ?: "未知原因"}") }
                    }
                }
            }
        }
    }
}

@Composable
private fun SwitchRow(label: String, on: Boolean, onChange: (Boolean) -> Unit) {
    val p = ArkColors.current
    Row(verticalAlignment = Alignment.CenterVertically, modifier = Modifier.fillMaxWidth().clickable { onChange(!on) }) {
        Text(label, fontSize = 14.sp, fontFamily = ArkSansFamily, color = p.textPrimary, modifier = Modifier.weight(1f))
        Box(Modifier.size(40.dp, 24.dp).clip(CircleShape).background(if (on) p.accent else p.subtleFill).padding(3.dp)) {
            Box(Modifier.align(if (on) Alignment.CenterEnd else Alignment.CenterStart).size(18.dp).clip(CircleShape).background(p.porcelain))
        }
    }
}

@Composable
private fun SheetButton(label: String, primary: Boolean, enabled: Boolean, modifier: Modifier = Modifier, onClick: () -> Unit) {
    val p = ArkColors.current
    Box(
        modifier.height(42.dp).clip(CircleShape).background(if (primary) p.ink else p.subtleFill).clickable(enabled = enabled, onClick = onClick),
        contentAlignment = Alignment.Center
    ) {
        Text(label, fontSize = 14.sp, fontWeight = FontWeight.Medium, fontFamily = ArkSansFamily,
            color = (if (primary) p.onInk else p.textPrimary).copy(alpha = if (enabled) 1f else 0.4f), maxLines = 1)
    }
}

/** After 「存到手机」 (mock p93-7): the .md file card with 打开 / 分享. */
@Composable
internal fun ExportDoneCard(saved: SavedExport, count: Int, onOpen: () -> Unit, onShare: () -> Unit, modifier: Modifier = Modifier) {
    val p = ArkColors.current
    val shape = RoundedCornerShape(14.dp)
    val size = if (saved.bytes >= 1024) "${saved.bytes / 1024} KB" else "${saved.bytes} B"
    Row(
        verticalAlignment = Alignment.CenterVertically,
        modifier = modifier.fillMaxWidth().clip(shape).background(p.surface).border(0.8.dp, p.hairline, shape).padding(10.dp)
    ) {
        Box(Modifier.size(36.dp).clip(RoundedCornerShape(10.dp)).background(p.accent.copy(alpha = 0.12f)), contentAlignment = Alignment.Center) {
            Icon(Icons.Rounded.Description, null, tint = p.accent, modifier = Modifier.size(20.dp))
        }
        Column(Modifier.weight(1f).padding(horizontal = 10.dp)) {
            Text(saved.name, fontSize = 13.sp, fontWeight = FontWeight.Medium, fontFamily = ArkSansFamily, color = p.textPrimary, maxLines = 1, overflow = TextOverflow.Ellipsis)
            Text("$size · $count 条 · 已存到 ${saved.where}", fontSize = 11.sp, fontFamily = ArkSansFamily, color = p.textSecondary, maxLines = 1, overflow = TextOverflow.Ellipsis)
        }
        listOf("打开" to onOpen, "分享" to onShare).forEach { (label, act) ->
            Text(label, fontSize = 13.sp, fontWeight = FontWeight.Medium, fontFamily = ArkSansFamily, color = p.accent,
                modifier = Modifier.clip(CircleShape).clickable(onClick = act).padding(horizontal = 6.dp, vertical = 4.dp))
        }
    }
}
