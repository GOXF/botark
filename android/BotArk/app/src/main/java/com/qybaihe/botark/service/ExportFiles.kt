package com.qybaihe.botark.service

import android.content.ContentValues
import android.content.Context
import android.content.Intent
import android.net.Uri
import android.os.Build
import android.os.Environment
import android.provider.MediaStore
import androidx.core.content.FileProvider
import java.io.File

/** Where an exported .md went: [uri] opens or shares it, [where] is shown on the file card. */
data class SavedExport(val uri: Uri, val name: String, val bytes: Int, val where: String)

private const val MIME = "text/markdown"

/**
 * #93 「存到手机」: Android 10+ writes 下载/BotArk through MediaStore (no storage permission).
 * Android 8–9 has no MediaStore.Downloads, so the file goes to the app's own download folder instead.
 */
fun saveExportToPhone(context: Context, name: String, markdown: String): SavedExport {
    val bytes = markdown.toByteArray(Charsets.UTF_8)
    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
        val values = ContentValues().apply {
            put(MediaStore.MediaColumns.DISPLAY_NAME, name)
            put(MediaStore.MediaColumns.MIME_TYPE, MIME)
            put(MediaStore.MediaColumns.RELATIVE_PATH, Environment.DIRECTORY_DOWNLOADS + "/BotArk")
            put(MediaStore.MediaColumns.IS_PENDING, 1)
        }
        val resolver = context.contentResolver
        val uri = resolver.insert(MediaStore.Downloads.EXTERNAL_CONTENT_URI, values) ?: error("系统没有给出保存位置")
        try {
            resolver.openOutputStream(uri)?.use { it.write(bytes) } ?: error("写不进下载目录")
            resolver.update(uri, ContentValues().apply { put(MediaStore.MediaColumns.IS_PENDING, 0) }, null, null)
        } catch (e: Exception) {
            resolver.delete(uri, null, null)
            throw e
        }
        return SavedExport(uri, name, bytes.size, "下载/BotArk")
    }
    val dir = File(context.getExternalFilesDir(Environment.DIRECTORY_DOWNLOADS) ?: context.filesDir, "BotArk").apply { mkdirs() }
    val file = File(dir, name).apply { writeBytes(bytes) }
    return SavedExport(FileProvider.getUriForFile(context, "${context.packageName}.fileprovider", file), name, bytes.size, "应用下载目录/BotArk")
}

/** A cache copy for 「分享…」 (FileProvider path `export/`). */
fun cacheExportForShare(context: Context, name: String, markdown: String): SavedExport {
    val dir = File(context.cacheDir, "export").apply { mkdirs() }
    val file = File(dir, name).apply { writeText(markdown, Charsets.UTF_8) }
    val uri = FileProvider.getUriForFile(context, "${context.packageName}.fileprovider", file)
    return SavedExport(uri, name, file.length().toInt(), "")
}

/** System share sheet with the file and the text itself, so chat apps that only take text still work. */
fun shareExport(context: Context, saved: SavedExport, markdown: String) {
    val send = Intent(Intent.ACTION_SEND).setType(MIME)
        .putExtra(Intent.EXTRA_STREAM, saved.uri)
        .putExtra(Intent.EXTRA_SUBJECT, saved.name)
        .putExtra(Intent.EXTRA_TEXT, markdown.take(100_000))
        .addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION)
    context.startActivity(Intent.createChooser(send, "分享会话").addFlags(Intent.FLAG_ACTIVITY_NEW_TASK))
}

/** 「打开」 on the file card; null when it opened, otherwise the reason to show. */
fun openExport(context: Context, saved: SavedExport): String? = runCatching {
    val view = Intent(Intent.ACTION_VIEW).setDataAndType(saved.uri, "text/plain")
        .addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION or Intent.FLAG_ACTIVITY_NEW_TASK)
    context.startActivity(Intent.createChooser(view, saved.name).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK))
    null
}.getOrElse { "手机上没有能打开 .md 的应用" }
