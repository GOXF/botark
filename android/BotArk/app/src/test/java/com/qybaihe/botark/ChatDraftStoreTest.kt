package com.qybaihe.botark

import com.qybaihe.botark.model.MobileOutboundAttachment
import com.qybaihe.botark.service.ChatDraft
import com.qybaihe.botark.service.ChatDraftStore
import java.io.File
import java.nio.file.Files
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test

class ChatDraftStoreTest {
    private val dir: File = Files.createTempDirectory("drafts").toFile()
    private val att = MobileOutboundAttachment("周报-第48周.xlsx", "application/vnd.ms-excel", "data:application/vnd.ms-excel;base64,AAAA", 86_000)

    @Test
    fun eachConversationKeepsItsOwnDraftAcrossStores() {
        val a = ChatDraft("bot/a:1", "帮我把周报第二节改短一点", listOf(att), 1_765_000_000_000)
        val b = ChatDraft("bot-b", "另一段", emptyList(), 1_765_000_000_001)
        ChatDraftStore(dir).apply { write(a); write(b) }
        // A new store over the same folder = the app started again after being killed.
        val back = ChatDraftStore(dir).readAll()
        assertEquals(mapOf(a.botId to a, b.botId to b), back)
    }

    @Test
    fun emptyDraftDeletesTheFile() {
        val store = ChatDraftStore(dir)
        store.write(ChatDraft("x", "要发的话"))
        assertTrue(store.readAll().containsKey("x"))
        store.write(ChatDraft("x", "  ")) // sent: composer cleared
        assertFalse(store.readAll().containsKey("x"))
        assertTrue(dir.listFiles().orEmpty().none { it.name.endsWith(".json") })
    }

    @Test
    fun attachmentOnlyDraftIsKeptAndBrokenFilesAreIgnored() {
        val store = ChatDraftStore(dir)
        store.write(ChatDraft("y", "", listOf(att)))
        File(dir, "broken.json").writeText("{not json")
        assertEquals(listOf(att), store.readAll()["y"]?.attachments)
        assertEquals(setOf("y"), store.readAll().keys)
    }
}
