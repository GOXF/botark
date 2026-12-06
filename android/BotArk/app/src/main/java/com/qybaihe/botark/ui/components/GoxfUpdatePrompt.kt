package com.qybaihe.botark.ui.components

import android.content.Intent
import android.net.Uri
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.platform.LocalContext
import com.qybaihe.botark.service.GoxfApkUpdate
import com.qybaihe.botark.service.GoxfUpdateChecker

/** Checks GOXF releases once per launch; offers the new APK, which the browser downloads and Android installs. */
@Composable
fun GoxfUpdatePrompt() {
    val context = LocalContext.current
    var update by remember { mutableStateOf<GoxfApkUpdate?>(null) }
    LaunchedEffect(Unit) { update = GoxfUpdateChecker.check() }
    val u = update ?: return
    AlertDialog(
        onDismissRequest = { update = null },
        title = { Text("有新版本") },
        text = {
            Text("${u.tag} 已发布。下载后点开安装包即可覆盖安装，数据会保留。第一次安装时系统会要你允许浏览器「安装未知应用」。")
        },
        confirmButton = {
            TextButton(onClick = {
                update = null
                runCatching { context.startActivity(Intent(Intent.ACTION_VIEW, Uri.parse(u.apkUrl))) }
            }) { Text("下载") }
        },
        dismissButton = { TextButton(onClick = { update = null }) { Text("以后再说") } }
    )
}
