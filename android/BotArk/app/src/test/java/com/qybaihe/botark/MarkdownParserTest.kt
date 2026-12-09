package com.qybaihe.botark

import com.qybaihe.botark.ui.markdown.MdBlock
import com.qybaihe.botark.ui.markdown.MdInline
import com.qybaihe.botark.ui.markdown.parseInline
import com.qybaihe.botark.ui.markdown.parseMarkdown
import com.qybaihe.botark.ui.markdown.tableColumnWidths
import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Test

class MarkdownParserTest {
    @Test
    fun headingsListsQuoteAndRule() {
        val blocks = parseMarkdown("## 标题 ##\n上线前：\n1. 备份\n2) 合并\n  - 子项\n* 星号\n\n> 先备份\n> 再动手\n\n---\n结尾")
        assertEquals(
            listOf(
                MdBlock.Heading(2, "标题"),
                MdBlock.Paragraph("上线前："),
                MdBlock.ListItem("1.", "备份", 0),
                MdBlock.ListItem("2.", "合并", 0),
                MdBlock.ListItem("•", "子项", 1),
                MdBlock.ListItem("•", "星号", 0),
                MdBlock.Quote("先备份\n再动手"),
                MdBlock.Rule,
                MdBlock.Paragraph("结尾")
            ),
            blocks
        )
    }

    @Test
    fun fencedCodeKeepsContentVerbatim() {
        val blocks = parseMarkdown("看：\n```bash\ngit push \\\n  origin x\n# 不是标题\n```\n完")
        assertEquals(MdBlock.Code("bash", "git push \\\n  origin x\n# 不是标题"), blocks[1])
        assertEquals(MdBlock.Paragraph("完"), blocks[2])
        // unclosed fence runs to the end instead of dropping text
        assertEquals(listOf(MdBlock.Code("", "a\nb")), parseMarkdown("```\na\nb"))
    }

    @Test
    fun tablesPadRowsAndKeepEscapedPipes() {
        val blocks = parseMarkdown("| 环境 | 分支 | 状态 |\n|---|:---:|--:|\n| 开发 | a\\|b | 通过 |\n| 预发 | main |\n下一段")
        assertEquals(
            MdBlock.Table(listOf(listOf("环境", "分支", "状态"), listOf("开发", "a|b", "通过"), listOf("预发", "main", ""))),
            blocks[0]
        )
        assertEquals(MdBlock.Paragraph("下一段"), blocks[1])
        val widths = tableColumnWidths((blocks[0] as MdBlock.Table).rows)
        assertEquals(3, widths.size)
        assertTrue(widths.all { it in 56..200 })
    }

    @Test
    fun plainTextIsOneParagraph() {
        assertEquals(listOf(MdBlock.Paragraph("你好\n第二行")), parseMarkdown("你好\n第二行"))
        assertEquals(emptyList<MdBlock>(), parseMarkdown("  \n"))
    }

    @Test
    fun inlineOnlyLinksHttp() {
        val spans = parseInline("**粗** 和 `code` 见 [文档](https://a.com/x) [坏](javascript:void) 以及 https://b.com/y。")
        assertEquals(
            listOf(
                MdInline.Text("粗", bold = true),
                MdInline.Text(" 和 "),
                MdInline.Text("code", code = true),
                MdInline.Text(" 见 "),
                MdInline.Link("文档", "https://a.com/x"),
                MdInline.Text(" 坏 以及 "),
                MdInline.Link("https://b.com/y", "https://b.com/y"),
                MdInline.Text("。")
            ),
            spans
        )
    }
}
