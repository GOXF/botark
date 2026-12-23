package com.qybaihe.botark.ui.screens

import android.content.ContentResolver
import android.content.Context
import android.graphics.Bitmap
import android.graphics.BitmapFactory
import android.net.Uri
import android.provider.OpenableColumns
import android.util.Base64
import androidx.compose.foundation.Image
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.rounded.Close
import androidx.compose.material.icons.rounded.Image
import androidx.compose.material.icons.rounded.PlayArrow
import androidx.compose.material3.Icon
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.remember
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.qybaihe.botark.model.AttachmentTooLargeException
import com.qybaihe.botark.model.MobileOutboundAttachment
import com.qybaihe.botark.model.imageAttachmentName
import com.qybaihe.botark.model.normalizeAttachmentMime
import com.qybaihe.botark.model.readBytesCapped
import com.qybaihe.botark.model.sanitizeAttachmentName
import com.qybaihe.botark.tr
import com.qybaihe.botark.model.SyncedMediaPart
import com.qybaihe.botark.ui.components.chatFileKind
import com.qybaihe.botark.ui.components.decodeBase64Image
import com.qybaihe.botark.ui.components.humanSize
import com.qybaihe.botark.ui.theme.ArkColors
import java.io.ByteArrayOutputStream
import java.io.File
import kotlin.math.max

// Moved out of ChatScreen.kt (#92): picking and encoding attachments.

internal const val MAX_VIDEO_ATTACHMENT_BYTES = 8L * 1024L * 1024L

// Upstream (#202 hardening): raw image bytes are downscaled/re-encoded before sending, so they get a
// larger (but still bounded) cap than the final attachment limit.
internal const val MAX_IMAGE_RAW_BYTES = 32L * 1024L * 1024L

/** Streams [uri] with a hard [maxBytes] cap (upstream readBytesCapped) instead of an unbounded readBytes(). */
private fun readUriCapped(
    cr: ContentResolver,
    uri: Uri,
    maxBytes: Long,
    unreadableMessage: String,
    tooLargeMessage: String
): ByteArray {
    val stream = cr.openInputStream(uri) ?: throw IllegalArgumentException(unreadableMessage)
    return stream.use {
        try {
            readBytesCapped(it, maxBytes)
        } catch (e: AttachmentTooLargeException) {
            throw IllegalArgumentException(tooLargeMessage)
        }
    }
}

@Composable
internal fun PendingAttachmentChip(
    attachment: MobileOutboundAttachment,
    onRemove: () -> Unit
) {
    val palette = ArkColors.current
    val thumb = remember(attachment.dataUrl) {
        if (attachment.mimeType.startsWith("image/")) decodeBase64Image(attachment.dataUrl) else null
    }
    Box(
        modifier = Modifier
            .size(62.dp)
            .clip(RoundedCornerShape(14.dp))
            .background(palette.surface)
            .border(0.8.dp, palette.hairline, RoundedCornerShape(14.dp))
    ) {
        if (thumb != null) {
            Image(
                bitmap = thumb,
                contentDescription = attachment.name,
                contentScale = ContentScale.Crop,
                modifier = Modifier.fillMaxSize()
            )
        } else {
            Column(
                horizontalAlignment = Alignment.CenterHorizontally,
                verticalArrangement = Arrangement.Center,
                modifier = Modifier.fillMaxSize().padding(4.dp)
            ) {
                Icon(
                    imageVector = Icons.Rounded.PlayArrow,
                    contentDescription = null,
                    tint = palette.textPrimary,
                    modifier = Modifier.size(20.dp)
                )
                Text(
                    text = attachment.name,
                    fontSize = 9.sp,
                    color = palette.textSecondary,
                    maxLines = 1,
                    overflow = TextOverflow.Ellipsis
                )
            }
        }
        Box(
            contentAlignment = Alignment.Center,
            modifier = Modifier
                .align(Alignment.TopEnd)
                .padding(3.dp)
                .size(18.dp)
                .clip(CircleShape)
                .background(Color.Black.copy(alpha = 0.65f))
                .clickable(onClick = onRemove)
        ) {
            Icon(Icons.Rounded.Close, contentDescription = tr("移除"), tint = Color.White, modifier = Modifier.size(11.dp))
        }
    }
}

internal fun encodeVisualUri(context: Context, uri: Uri): Result<MobileOutboundAttachment> = runCatching {
    val cr = context.contentResolver
    val mime = normalizeAttachmentMime(cr.getType(uri)) ?: "image/jpeg"
    val (rawName, rawSize) = queryDisplayMeta(cr, uri)

    if (mime.startsWith("video/")) {
        if (rawSize > MAX_VIDEO_ATTACHMENT_BYTES) {
            throw IllegalArgumentException(tr("视频超过 8MB 限制，请裁剪后再发"))
        }
        val bytes = readUriCapped(
            cr, uri, MAX_VIDEO_ATTACHMENT_BYTES,
            unreadableMessage = tr("无法读取视频文件"),
            tooLargeMessage = tr("视频超过 8MB 限制，请裁剪后再发")
        )
        if (bytes.isEmpty()) throw IllegalArgumentException(tr("文件为空，无法发送"))
        val b64 = Base64.encodeToString(bytes, Base64.NO_WRAP)
        val ext = mime.substringAfter('/').substringBefore(';').ifBlank { "mp4" }
        val finalName = sanitizeAttachmentName(rawName, "video_${System.currentTimeMillis()}.$ext")
        return@runCatching MobileOutboundAttachment(
            name = finalName,
            mimeType = mime,
            dataUrl = "data:$mime;base64,$b64",
            size = bytes.size.toLong()
        )
    }

    val rawBytes = readUriCapped(
        cr, uri, MAX_IMAGE_RAW_BYTES,
        unreadableMessage = tr("无法读取图片文件"),
        tooLargeMessage = tr("图片超过 32MB 限制")
    )
    val decoded = BitmapFactory.decodeByteArray(rawBytes, 0, rawBytes.size)
        ?: throw IllegalArgumentException(tr("不支持的图片格式"))

    val maxDim = max(decoded.width, decoded.height)
    val targetBitmap = if (maxDim > 1600) {
        val ratio = 1600f / maxDim.toFloat()
        val w = (decoded.width * ratio).toInt().coerceAtLeast(1)
        val h = (decoded.height * ratio).toInt().coerceAtLeast(1)
        Bitmap.createScaledBitmap(decoded, w, h, true)
    } else {
        decoded
    }

    val out = ByteArrayOutputStream()
    val outMime: String
    val outExt: String
    if (mime == "image/png" && rawBytes.size <= 1_400_000 && targetBitmap === decoded) {
        out.write(rawBytes)
        outMime = "image/png"
        outExt = "png"
    } else {
        targetBitmap.compress(Bitmap.CompressFormat.JPEG, 86, out)
        outMime = "image/jpeg"
        outExt = "jpg"
    }
    if (targetBitmap !== decoded) targetBitmap.recycle()
    decoded.recycle()

    val encodedBytes = out.toByteArray()
    val b64 = Base64.encodeToString(encodedBytes, Base64.NO_WRAP)
    MobileOutboundAttachment(
        name = imageAttachmentName(rawName, outExt, "photo_${System.currentTimeMillis()}"),
        mimeType = outMime,
        dataUrl = "data:$outMime;base64,$b64",
        size = encodedBytes.size.toLong()
    )
}

internal fun queryDisplayMeta(cr: ContentResolver, uri: Uri): Pair<String?, Long> {
    var name: String? = null
    var size = 0L
    runCatching {
        cr.query(uri, arrayOf(OpenableColumns.DISPLAY_NAME, OpenableColumns.SIZE), null, null, null)?.use { c ->
            if (c.moveToFirst()) {
                val nameIdx = c.getColumnIndex(OpenableColumns.DISPLAY_NAME)
                if (nameIdx >= 0 && !c.isNull(nameIdx)) name = c.getString(nameIdx)
                val sizeIdx = c.getColumnIndex(OpenableColumns.SIZE)
                if (sizeIdx >= 0 && !c.isNull(sizeIdx)) size = c.getLong(sizeIdx)
            }
        }
    }
    return name to size
}

internal fun materializeVideoFile(context: Context, part: SyncedMediaPart): File? {
    if (!part.path.startsWith("data:")) return null
    val commaIdx = part.path.indexOf(',')
    if (commaIdx <= 0) return null
    val header = part.path.substring(5, commaIdx)
    val mime = header.substringBefore(';').lowercase()
    val ext = when {
        mime.contains("webm") -> "webm"
        mime.contains("quicktime") || mime.contains("mov") -> "mov"
        else -> "mp4"
    }
    val hash = part.path.hashCode().toUInt().toString(16)
    val file = File(context.cacheDir, "botark_vid_$hash.$ext")
    if (file.exists() && file.length() > 0L) return file
    return runCatching {
        val bytes = Base64.decode(part.path.substring(commaIdx + 1), Base64.DEFAULT)
        file.writeBytes(bytes)
        file
    }.getOrNull()
}

/** Desktop Composer caps (src/renderer/src/components/chat/attachmentDraft.ts): images 20 MB, other files 50 MB. */
internal const val MAX_IMAGE_FILE_BYTES = 20L * 1024L * 1024L
internal const val MAX_OTHER_FILE_BYTES = 50L * 1024L * 1024L

internal fun fileLimitFor(mime: String): Long = if (mime.startsWith("image/")) MAX_IMAGE_FILE_BYTES else MAX_OTHER_FILE_BYTES

/** #92 「文件」: any document from the system picker, sent as-is (no recompression). */
internal fun encodeFileUri(context: Context, uri: Uri): Result<MobileOutboundAttachment> = runCatching {
    val cr = context.contentResolver
    // Upstream: never forward an unvalidated provider type; malformed / wildcard types go as octet-stream.
    val mime = normalizeAttachmentMime(cr.getType(uri)) ?: "application/octet-stream"
    val (rawName, rawSize) = queryDisplayMeta(cr, uri)
    val limit = fileLimitFor(mime)
    val tooBig = "文件超过 ${limit / 1048576} MB 上限，和电脑端一样"
    if (rawSize > limit) throw IllegalArgumentException(tooBig)
    val bytes = readUriCapped(cr, uri, limit, unreadableMessage = "无法读取文件", tooLargeMessage = tooBig)
    if (bytes.isEmpty()) throw IllegalArgumentException("文件是空的")
    MobileOutboundAttachment(
        name = sanitizeAttachmentName(rawName, "file_${System.currentTimeMillis()}"),
        mimeType = mime,
        dataUrl = "data:$mime;base64,${Base64.encodeToString(bytes, Base64.NO_WRAP)}",
        size = bytes.size.toLong()
    )
}

/** 「2.4 MB · PDF · 待发送」 under a picked file. */
internal fun draftFileMeta(att: MobileOutboundAttachment): String {
    val size = att.size ?: ((att.dataUrl.length - att.dataUrl.indexOf(',') - 1) * 3L / 4)
    return "${humanSize(size)} · ${chatFileKind(att.name, att.mimeType).label} · 待发送"
}

internal fun MobileOutboundAttachment.isVisual(): Boolean = mimeType.startsWith("image/") || mimeType.startsWith("video/")
