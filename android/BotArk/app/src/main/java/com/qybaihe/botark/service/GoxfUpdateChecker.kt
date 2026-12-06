package com.qybaihe.botark.service

import com.qybaihe.botark.BuildConfig
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import kotlinx.serialization.SerialName
import kotlinx.serialization.Serializable
import kotlinx.serialization.json.Json
import okhttp3.OkHttpClient
import okhttp3.Request
import java.util.concurrent.TimeUnit

/** A newer GOXF build with an APK attached (GitHub release of GOXF/botark). */
data class GoxfApkUpdate(val tag: String, val apkUrl: String, val releaseUrl: String)

@Serializable
internal data class GhAsset(val name: String, @SerialName("browser_download_url") val url: String)

@Serializable
internal data class GhRelease(
    @SerialName("tag_name") val tag: String,
    @SerialName("html_url") val htmlUrl: String = "",
    @SerialName("published_at") val publishedAt: String? = null,
    val draft: Boolean = false,
    val assets: List<GhAsset> = emptyList()
)

object GoxfUpdateChecker {
    private const val RELEASES = "https://api.github.com/repos/GOXF/botark/releases?per_page=20"
    private val json = Json { ignoreUnknownKeys = true }
    private val client = OkHttpClient.Builder().callTimeout(15, TimeUnit.SECONDS).build()

    /** Null when up to date, offline, or a local build (no GOXF tag stamped by CI). */
    suspend fun check(): GoxfApkUpdate? = withContext(Dispatchers.IO) {
        if (BuildConfig.GOXF_TAG.isBlank()) return@withContext null
        runCatching {
            val req = Request.Builder().url(RELEASES).header("Accept", "application/vnd.github+json").build()
            client.newCall(req).execute().use { r -> if (r.isSuccessful) r.body?.string() else null }
        }.getOrNull()?.let { pickNewer(it, BuildConfig.GOXF_TAG, BuildConfig.GOXF_BUILT_AT) }
    }

    /**
     * Newest published release carrying an APK, if it is not this build and was published after it was built.
     * ISO-8601 UTC strings ("2026-12-06T04:00:00Z") compare correctly as text.
     */
    internal fun pickNewer(releasesJson: String, currentTag: String, builtAt: String): GoxfApkUpdate? {
        val releases = runCatching { json.decodeFromString<List<GhRelease>>(releasesJson) }.getOrNull() ?: return null
        val newest = releases
            .filter { !it.draft && it.publishedAt != null && it.assets.any { a -> a.name.endsWith("-android.apk") } }
            .maxByOrNull { it.publishedAt!! } ?: return null
        if (newest.tag == currentTag || newest.publishedAt!! <= builtAt) return null
        val apk = newest.assets.first { it.name.endsWith("-android.apk") }
        return GoxfApkUpdate(newest.tag, apk.url, newest.htmlUrl)
    }
}
