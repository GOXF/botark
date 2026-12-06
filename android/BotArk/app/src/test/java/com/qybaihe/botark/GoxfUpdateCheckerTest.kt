package com.qybaihe.botark

import com.qybaihe.botark.service.GoxfUpdateChecker
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Test

class GoxfUpdateCheckerTest {
    private fun rel(tag: String, at: String, apk: Boolean = true, draft: Boolean = false) = """
        {"tag_name":"$tag","html_url":"https://x/$tag","published_at":"$at","draft":$draft,
         "assets":[${if (apk) """{"name":"BotArk-${tag.drop(1)}-android.apk","browser_download_url":"https://x/$tag.apk"}""" else """{"name":"patch.zip","browser_download_url":"https://x/p"}"""}]}
    """.trimIndent()

    private val list = "[" + listOf(
        rel("v0.18.0-goxf.dev.ccc", "2026-12-06T05:00:00Z", apk = false),
        rel("v0.18.0-goxf.dev.bbb", "2026-12-06T04:00:00Z"),
        rel("v0.18.0-goxf.dev.zzz", "2026-12-06T06:00:00Z", draft = true),
        rel("v0.18.0-goxf.dev.aaa", "2026-12-06T03:00:00Z")
    ).joinToString(",") + "]"

    @Test
    fun offersNewestReleaseWithApk() {
        val u = GoxfUpdateChecker.pickNewer(list, "v0.18.0-goxf.dev.aaa", "2026-12-06T02:55:00Z")
        assertEquals("v0.18.0-goxf.dev.bbb", u?.tag)
        assertEquals("https://x/v0.18.0-goxf.dev.bbb.apk", u?.apkUrl)
    }

    @Test
    fun nothingWhenCurrentOrOlder() {
        assertNull(GoxfUpdateChecker.pickNewer(list, "v0.18.0-goxf.dev.bbb", "2026-12-06T03:55:00Z"))
        // Built after the newest APK release (e.g. installed a newer build by hand).
        assertNull(GoxfUpdateChecker.pickNewer(list, "v0.18.0-goxf.dev.new", "2026-12-06T04:30:00Z"))
    }

    @Test
    fun badJsonIsIgnored() {
        assertNull(GoxfUpdateChecker.pickNewer("{\"message\":\"API rate limit exceeded\"}", "v1", "2026-01-01T00:00:00Z"))
    }
}
