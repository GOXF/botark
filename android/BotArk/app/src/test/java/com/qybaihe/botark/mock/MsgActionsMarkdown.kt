package com.qybaihe.botark.mock

import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.horizontalScroll
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.IntrinsicSize
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxHeight
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.rounded.ContentCopy
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.qybaihe.botark.ui.theme.ArkColors
import com.qybaihe.botark.ui.theme.ArkMonoFamily
import com.qybaihe.botark.ui.theme.ArkSansFamily

/** Proposed Markdown rendering inside a bot bubble (#92 item 3). */
@Composable
internal fun MaMarkdownBubble() {
    MaBubble(isUser = false, maxWidth = 340.dp) {
        MaHeading("部署检查清单", 15)
        MaBody("上线前按顺序过一遍：")
        MaListItem("1.", "备份数据库，记下回滚命令")
        MaListItem("2.", "合并 PR，等 CI 全绿")
        MaListItem("3.", "灰度 10% 用户，观察 30 分钟")
        MaHeading("注意", 14)
        MaListItem("•", "令牌只放安全表单，不进聊天")
        MaListItem("•", "生产环境改动先征得同意")
        MaCodeBlock("bash", "git -c core.hooksPath=NUL \\\n  push origin goxf/feat-x\ngh pr create --draft")
        MaTable()
        MaBlockquote("先备份，再动手；留好回滚办法。")
    }
}

@Composable
private fun MaHeading(text: String, size: Int) {
    val p = ArkColors.current
    Text(
        text, fontSize = size.sp, lineHeight = (size + 6).sp, fontWeight = if (size >= 15) FontWeight.SemiBold else FontWeight.Medium,
        fontFamily = ArkSansFamily, color = p.textPrimary
    )
}

@Composable
private fun MaBody(text: String) {
    Text(text, fontSize = 14.sp, lineHeight = 20.sp, fontFamily = ArkSansFamily, color = ArkColors.current.textPrimary)
}

@Composable
private fun MaListItem(marker: String, text: String) {
    val p = ArkColors.current
    Row {
        Text(marker, fontSize = 14.sp, lineHeight = 20.sp, fontFamily = ArkSansFamily, color = p.textSecondary, modifier = Modifier.width(20.dp))
        Text(text, fontSize = 14.sp, lineHeight = 20.sp, fontFamily = ArkSansFamily, color = p.textPrimary)
    }
}

@Composable
private fun MaCodeBlock(lang: String, code: String) {
    val p = ArkColors.current
    Box(Modifier.fillMaxWidth().clip(RoundedCornerShape(MaRadiusLg)).background(p.subtleFill)) {
        Column(Modifier.padding(start = 12.dp, top = 8.dp, end = 44.dp, bottom = 10.dp)) {
            Text(lang, fontSize = 11.sp, fontFamily = ArkMonoFamily, color = p.textTertiary)
            Text(code, fontSize = 12.sp, lineHeight = 18.sp, fontFamily = ArkMonoFamily, color = p.textPrimary, softWrap = false)
        }
        Box(Modifier.align(Alignment.TopEnd).padding(6.dp)) {
            MaCircleButton(Icons.Rounded.ContentCopy, "复制代码", filled = false, size = 28.dp)
        }
    }
}

private val tableRows = listOf(
    listOf("环境", "分支", "状态", "负责人", "上次部署"),
    listOf("开发", "goxf/portable", "通过", "GOXF", "12-06 16:40"),
    listOf("预发", "main", "待审", "GOXF", "12-05 21:10"),
    listOf("生产", "v1.8.2", "运行中", "GOXF", "12-01 10:00")
)

@Composable
private fun MaTable() {
    val p = ArkColors.current
    Column {
        Row(
            Modifier.fillMaxWidth().clip(RoundedCornerShape(MaRadiusLg)).border(0.8.dp, p.hairline, RoundedCornerShape(MaRadiusLg))
                .horizontalScroll(rememberScrollState())
        ) {
            Column {
                tableRows.forEachIndexed { i, row ->
                    Row(Modifier.background(if (i == 0) p.subtleFill else p.surface)) {
                        row.forEachIndexed { j, cell ->
                            Text(
                                cell, fontSize = 13.sp, fontFamily = ArkSansFamily, maxLines = 1, softWrap = false,
                                fontWeight = if (i == 0) FontWeight.Medium else FontWeight.Normal,
                                color = if (i == 0) p.textSecondary else p.textPrimary,
                                modifier = Modifier.width(if (j == 1) 116.dp else 76.dp).padding(horizontal = 10.dp, vertical = 7.dp)
                            )
                        }
                    }
                }
            }
        }
        Text("表格可左右滑动 →", fontSize = 11.sp, fontFamily = ArkSansFamily, color = p.textTertiary, modifier = Modifier.padding(top = 4.dp))
    }
}

@Composable
private fun MaBlockquote(text: String) {
    val p = ArkColors.current
    Row(Modifier.height(IntrinsicSize.Min)) {
        Box(Modifier.width(3.dp).fillMaxHeight().clip(RoundedCornerShape(MaRadiusMd)).background(p.textTertiary))
        Text(
            text, fontSize = 14.sp, lineHeight = 20.sp, fontFamily = ArkSansFamily, color = p.textSecondary,
            modifier = Modifier.padding(start = 10.dp)
        )
    }
}
