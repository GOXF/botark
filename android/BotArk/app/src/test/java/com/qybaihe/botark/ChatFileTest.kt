package com.qybaihe.botark

import androidx.compose.ui.graphics.Color
import androidx.compose.ui.text.LinkAnnotation
import com.qybaihe.botark.ui.components.ChatFileKind
import com.qybaihe.botark.ui.components.chatFileKind
import com.qybaihe.botark.ui.screens.renderMessageText
import org.junit.Assert.assertEquals
import org.junit.Test

class ChatFileTest {
    @Test
    fun classifiesLikeDesktop() {
        assertEquals(ChatFileKind.HTML, chatFileKind("a.HTML", null))
        assertEquals(ChatFileKind.PDF, chatFileKind("x", "application/pdf"))
        assertEquals(ChatFileKind.ARCHIVE, chatFileKind("素材.zip", null))
        assertEquals(ChatFileKind.TABLE, chatFileKind("数据.xlsx", null))
        assertEquals(ChatFileKind.PROGRAM, chatFileKind("setup.exe", "application/octet-stream"))
        assertEquals(ChatFileKind.PROGRAM, chatFileKind("run.sh", "text/plain"))
        assertEquals(ChatFileKind.PROGRAM, chatFileKind("app.apk", null))
        assertEquals(ChatFileKind.OTHER, chatFileKind("blob", null))
    }

    @Test
    fun onlyHttpLinksAreTappable() {
        val text = renderMessageText("看 https://a.com/x。还有 **ftp://b.com** 和 javascript:alert(1)", Color.Blue) {}
        val links = text.getLinkAnnotations(0, text.length).map { (it.item as LinkAnnotation.Clickable).tag }
        assertEquals(listOf("https://a.com/x"), links)
        assertEquals("看 https://a.com/x。还有 ftp://b.com 和 javascript:alert(1)", text.text)
    }
}
