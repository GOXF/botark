package com.qybaihe.botark

import com.qybaihe.botark.model.PlatformId
import com.qybaihe.botark.model.WorkspaceSnapshot
import kotlinx.serialization.json.Json
import org.junit.Assert.assertEquals
import org.junit.Test

class PlatformIdTest {
    private val json = Json { ignoreUnknownKeys = true }

    @Test
    fun newAndUnknownPlatformsDecodeInsteadOfFailingTheSnapshot() {
        val raw = """{"version":1,"bots":[
            {"id":"a","platformId":"ds-bot","name":"DS","activeAccountId":"x"},
            {"id":"b","platformId":"gemini","name":"G","activeAccountId":"x"},
            {"id":"c","platformId":"external","name":"E","activeAccountId":"x"},
            {"id":"d","platformId":"some-future-bot","name":"F","activeAccountId":"x"},
            {"id":"e","platformId":"meta-muse","name":"M","activeAccountId":"x"}]}"""
        val snap = json.decodeFromString<WorkspaceSnapshot>(raw)
        assertEquals(
            listOf(PlatformId.DS_BOT, PlatformId.GEMINI, PlatformId.EXTERNAL, PlatformId.UNKNOWN, PlatformId.META_MUSE),
            snap.bots.map { it.platformId }
        )
    }

    @Test
    fun encodesWireId() {
        assertEquals("\"ds-bot\"", json.encodeToString(PlatformId.serializer(), PlatformId.DS_BOT))
    }
}
