package com.qybaihe.botark.ui.components

import android.content.ActivityNotFoundException
import android.content.Context
import android.content.Intent
import android.net.Uri
import android.util.Base64
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.widthIn
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.rounded.InsertDriveFile
import androidx.compose.material.icons.automirrored.rounded.OpenInNew
import androidx.compose.material.icons.rounded.Article
import androidx.compose.material.icons.rounded.Block
import androidx.compose.material.icons.rounded.Computer
import androidx.compose.material.icons.rounded.Done
import androidx.compose.material.icons.rounded.ErrorOutline
import androidx.compose.material.icons.rounded.FolderZip
import androidx.compose.material.icons.rounded.Language
import androidx.compose.material.icons.rounded.PictureAsPdf
import androidx.compose.material.icons.rounded.Schedule
import androidx.compose.material.icons.rounded.TableChart
import androidx.compose.material.icons.rounded.Terminal
import androidx.compose.material3.CircularProgressIndicator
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
import androidx.core.content.FileProvider
import com.qybaihe.botark.model.SyncedMediaPart
import com.qybaihe.botark.ui.theme.ArkColors
import com.qybaihe.botark.ui.theme.ArkMonoFamily
import com.qybaihe.botark.ui.theme.ArkPalette
import com.qybaihe.botark.ui.theme.ArkSansFamily
import java.io.File
import java.util.Locale

/** Same rules as desktop goxfOpenFile / fileKind (#64), plus apk: a chat never installs an app. */
enum class ChatFileKind(val label: String) {
    HTML("网页"), PDF("PDF"), ARCHIVE("压缩包"), TABLE("表格"), DOCUMENT("文档"), TEXT("文本"), PROGRAM("程序"), OTHER("文件")
}

private val BLOCKED_EXT = setOf(
    "exe", "com", "bat", "cmd", "ps1", "psm1", "vbs", "vbe", "js", "jse", "wsf", "wsh", "msi", "msp", "scr",
    "pif", "hta", "cpl", "lnk", "jar", "reg", "sh", "app", "command", "appref-ms", "url", "scf", "inf", "dll", "apk"
)

fun chatFileExt(name: String): String =
    name.substringBefore('?').substringBefore('#').substringAfterLast('/').substringAfterLast('.', "").lowercase(Locale.ROOT)

fun chatFileKind(name: String, mimeType: String?): ChatFileKind {
    val ext = chatFileExt(name)
    val mime = mimeType.orEmpty().substringBefore(';').trim().lowercase(Locale.ROOT)
    return when {
        ext in BLOCKED_EXT || "x-msdownload" in mime || "vnd.android.package" in mime -> ChatFileKind.PROGRAM
        "html" in mime || ext == "html" || ext == "htm" -> ChatFileKind.HTML
        mime.endsWith("/pdf") || ext == "pdf" -> ChatFileKind.PDF
        ext in setOf("zip", "rar", "7z", "tar", "gz", "tgz", "bz2", "xz", "zst") || "zip" in mime -> ChatFileKind.ARCHIVE
        ext in setOf("csv", "tsv", "xls", "xlsx", "ods", "numbers") || "spreadsheet" in mime || "ms-excel" in mime -> ChatFileKind.TABLE
        ext in setOf("doc", "docx", "ppt", "pptx", "odt", "odp", "rtf", "key", "pages") || "officedocument" in mime || "msword" in mime -> ChatFileKind.DOCUMENT
        ext in setOf("txt", "md", "json", "log", "xml", "yaml", "yml") || mime.startsWith("text/") -> ChatFileKind.TEXT
        else -> ChatFileKind.OTHER
    }
}

/** Only an inline `data:` part is on the phone; anything else stayed on the desktop (too big to sync). */
fun SyncedMediaPart.isOnPhone(): Boolean = path.startsWith("data:")

fun SyncedMediaPart.displayName(): String = name?.takeIf { it.isNotBlank() } ?: path.substringAfterLast('/').substringBefore(',')

private fun SyncedMediaPart.byteSize(): Long? =
    if (isOnPhone()) path.length.minus(path.indexOf(',') + 1).times(3L).div(4) else null

internal fun humanSize(bytes: Long): String = when {
    bytes >= 1024L * 1024L -> String.format(Locale.ROOT, "%.1f MB", bytes / 1048576.0)
    bytes >= 1024L -> "${bytes / 1024} KB"
    else -> "$bytes B"
}

internal fun ChatFileKind.icon(): ImageVector = when (this) {
    ChatFileKind.HTML -> Icons.Rounded.Language
    ChatFileKind.PDF -> Icons.Rounded.PictureAsPdf
    ChatFileKind.ARCHIVE -> Icons.Rounded.FolderZip
    ChatFileKind.TABLE -> Icons.Rounded.TableChart
    ChatFileKind.DOCUMENT, ChatFileKind.TEXT -> Icons.Rounded.Article
    ChatFileKind.PROGRAM -> Icons.Rounded.Terminal
    ChatFileKind.OTHER -> Icons.AutoMirrored.Rounded.InsertDriveFile
}

internal fun ChatFileKind.tint(p: ArkPalette): Color = when (this) {
    ChatFileKind.HTML -> p.prismBlue
    ChatFileKind.PDF -> p.rose
    ChatFileKind.ARCHIVE -> p.amber
    ChatFileKind.TABLE -> p.emerald
    ChatFileKind.DOCUMENT, ChatFileKind.TEXT -> p.prismViolet
    ChatFileKind.PROGRAM, ChatFileKind.OTHER -> p.textTertiary
}

@Composable
fun FileCard(part: SyncedMediaPart, onOpen: (SyncedMediaPart) -> Unit) {
    val palette = ArkColors.current
    val name = part.displayName()
    val kind = chatFileKind(name, part.mimeType)
    val blocked = kind == ChatFileKind.PROGRAM
    val onPhone = part.isOnPhone()
    val canOpen = onPhone && !blocked
    val how = when {
        blocked -> "手机上不打开"
        !onPhone -> "太大，只在电脑上"
        kind == ChatFileKind.HTML -> "浏览器打开"
        else -> "系统打开"
    }
    val meta = listOfNotNull(kind.label, part.byteSize()?.let(::humanSize), how).joinToString(" · ")
    val shape = RoundedCornerShape(14.dp)
    Row(
        verticalAlignment = Alignment.CenterVertically,
        horizontalArrangement = Arrangement.spacedBy(10.dp),
        modifier = Modifier
            .widthIn(max = 268.dp)
            .fillMaxWidth()
            .clip(shape)
            .background(palette.surface)
            .border(0.8.dp, palette.hairline, shape)
            .then(if (canOpen) Modifier.clickable { onOpen(part) } else Modifier)
            .padding(horizontal = 11.dp, vertical = 9.dp)
    ) {
        val tint = kind.tint(palette)
        Box(
            contentAlignment = Alignment.Center,
            modifier = Modifier.size(32.dp).clip(RoundedCornerShape(9.dp)).background(tint.copy(alpha = if (blocked) 0.08f else 0.13f))
        ) { Icon(kind.icon(), null, tint = if (blocked) palette.textTertiary else tint, modifier = Modifier.size(17.dp)) }
        Column(Modifier.weight(1f)) {
            Text(
                name, fontSize = 13.sp, fontFamily = ArkSansFamily, fontWeight = FontWeight.SemiBold,
                color = if (blocked) palette.textSecondary else palette.textPrimary, maxLines = 1, overflow = TextOverflow.Ellipsis
            )
            Text(meta, fontSize = 11.sp, fontFamily = ArkSansFamily, color = palette.textTertiary, maxLines = 1, overflow = TextOverflow.Ellipsis)
        }
        val action = when {
            blocked -> Icons.Rounded.Block
            !onPhone -> Icons.Rounded.Computer
            else -> Icons.AutoMirrored.Rounded.OpenInNew
        }
        Icon(action, null, tint = if (canOpen) palette.textSecondary else palette.textTertiary, modifier = Modifier.size(16.dp))
    }
}

/** Writes the inline file to cache and hands it to the system. Returns an error to show, or null. */
fun openChatFile(context: Context, part: SyncedMediaPart): String? {
    val name = part.displayName().replace(Regex("[\\\\/:*?\"<>|]"), "_").ifBlank { "file" }
    if (chatFileKind(name, part.mimeType) == ChatFileKind.PROGRAM) return "程序文件不在手机上打开"
    if (!part.isOnPhone()) return "文件太大，只在电脑上"
    return runCatching {
        val bytes = Base64.decode(part.path.substringAfter(','), Base64.DEFAULT)
        val dir = File(context.cacheDir, "open/${System.currentTimeMillis()}").apply { mkdirs() }
        val file = File(dir, name).apply { writeBytes(bytes) }
        val uri = FileProvider.getUriForFile(context, "${context.packageName}.fileprovider", file)
        val mime = part.mimeType?.substringBefore(';')?.takeIf { it.isNotBlank() } ?: "application/octet-stream"
        val intent = Intent(Intent.ACTION_VIEW).setDataAndType(uri, mime)
            .addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION or Intent.FLAG_ACTIVITY_NEW_TASK)
        context.startActivity(Intent.createChooser(intent, name).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK))
        null
    }.getOrElse { if (it is ActivityNotFoundException) "手机上没有能打开这个文件的应用" else "打开失败：${it.message}" }
}

/** Only http(s) links leave the app (same rule as desktop). */
fun openChatLink(context: Context, url: String): Boolean {
    if (!Regex("^https?://", RegexOption.IGNORE_CASE).containsMatchIn(url)) return false
    return runCatching {
        context.startActivity(Intent(Intent.ACTION_VIEW, Uri.parse(url)).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK))
    }.isSuccess
}

/** Under the user's bubble: 发送中 / 已送达 / 没回复 / 失败, the last two tappable to retry on the desktop. */
@Composable
fun DeliveryLine(delivery: String?, onRetry: (() -> Unit)?) {
    val palette = ArkColors.current
    val retry = if (onRetry != null) " · 点这里重发" else ""
    val (label, color) = when (delivery) {
        "sending" -> "发送中" to palette.textTertiary
        "accepted", "sent" -> "已送达" to palette.textTertiary
        "no-reply" -> "对方没回复$retry" to palette.amber
        "failed" -> "发送失败$retry" to palette.rose
        else -> return
    }
    Row(
        verticalAlignment = Alignment.CenterVertically,
        horizontalArrangement = Arrangement.spacedBy(4.dp),
        modifier = Modifier
            .then(if (onRetry != null) Modifier.clip(RoundedCornerShape(6.dp)).clickable(onClick = onRetry) else Modifier)
            .padding(horizontal = 4.dp, vertical = 2.dp)
    ) {
        when (delivery) {
            "sending" -> CircularProgressIndicator(strokeWidth = 1.4.dp, color = color, modifier = Modifier.size(10.dp))
            "no-reply" -> Icon(Icons.Rounded.Schedule, null, tint = color, modifier = Modifier.size(11.dp))
            "failed" -> Icon(Icons.Rounded.ErrorOutline, null, tint = color, modifier = Modifier.size(11.dp))
            else -> Icon(Icons.Rounded.Done, null, tint = color, modifier = Modifier.size(11.dp))
        }
        Text(label, fontSize = 10.sp, fontFamily = ArkMonoFamily, color = color)
    }
}
