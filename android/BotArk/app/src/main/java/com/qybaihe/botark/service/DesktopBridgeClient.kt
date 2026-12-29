package com.qybaihe.botark.service

import com.qybaihe.botark.tr
import android.os.Build
import com.qybaihe.botark.model.CreateRoomApiResponse
import com.qybaihe.botark.model.CreateRoomRequest
import com.qybaihe.botark.model.DecideDecisionApiResponse
import com.qybaihe.botark.model.DecideDecisionRequest
import com.qybaihe.botark.model.DirectHermesCredential
import com.qybaihe.botark.model.HistoryPage
import com.qybaihe.botark.model.HostRouting
import com.qybaihe.botark.model.InteractionResponse
import com.qybaihe.botark.model.MOBILE_CLIENT_CAPABILITIES
import com.qybaihe.botark.model.McpResponse
import com.qybaihe.botark.model.SessionsPage
import com.qybaihe.botark.model.MobileOutboundAttachment
import com.qybaihe.botark.model.MobileSendCommand
import com.qybaihe.botark.model.ReplyDraft
import com.qybaihe.botark.model.MobileWsEnvelope
import com.qybaihe.botark.model.PairApiResponse
import com.qybaihe.botark.model.PairedDesktopInfo
import com.qybaihe.botark.model.PairingPayload
import com.qybaihe.botark.model.PlatformId
import com.qybaihe.botark.model.PromptTemplatesApiResponse
import com.qybaihe.botark.model.SnapshotFetchResult
import com.qybaihe.botark.model.StopLiveRunApiResponse
import com.qybaihe.botark.model.SyncedPromptTemplate
import com.qybaihe.botark.model.TranscriptExportApiResponse
import com.qybaihe.botark.model.WorkspaceSnapshot
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.async
import kotlinx.coroutines.awaitAll
import kotlinx.coroutines.coroutineScope
import kotlinx.coroutines.withContext
import kotlinx.serialization.Serializable
import kotlinx.serialization.encodeToString
import kotlinx.serialization.json.Json
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.JsonPrimitive
import kotlinx.serialization.json.booleanOrNull
import kotlinx.serialization.json.jsonPrimitive
import okhttp3.HttpUrl.Companion.toHttpUrl
import okhttp3.MediaType.Companion.toMediaType
import okhttp3.OkHttpClient
import okhttp3.Request
import okhttp3.RequestBody
import okhttp3.RequestBody.Companion.toRequestBody
import okhttp3.Response
import okhttp3.WebSocket
import okhttp3.WebSocketListener
import java.util.concurrent.TimeUnit

class DesktopBridgeException(
    message: String,
    val unauthorized: Boolean = false,
    val code: String? = null
) : Exception(message)

@Serializable
private data class PairRequestBody(
    val pairToken: String,
    val deviceName: String,
    val deviceModel: String
)

@Serializable
private data class ApprovalDecisionBody(
    val platformId: String,
    val decision: String
)

@Serializable
private data class OptionPickBody(val text: String, val index: Int)

@Serializable
private data class SnapshotApiResponse(
    val ok: Boolean = false,
    val snapshot: WorkspaceSnapshot? = null,
    val capabilities: List<String>? = null,
    val snapshotRevision: Long? = null,
    val snapshotEpoch: String? = null
)

@Serializable
private data class SendConclusionBody(val messageId: String)

@Serializable
private data class WsHelloFrame(val type: String, val capabilities: List<String>)

@Serializable
private data class DesktopCommandResponse(val messageId: String? = null, val message: String? = null)

class DesktopBridgeClient internal constructor(private val client: OkHttpClient) {
    constructor() : this(
        OkHttpClient.Builder()
            .connectTimeout(10, TimeUnit.SECONDS)
            .readTimeout(30, TimeUnit.SECONDS)
            .pingInterval(20, TimeUnit.SECONDS)
            .build()
    )

    companion object {
        /**
         * Advertised to the desktop (`X-BotArk-Caps` header on HTTP, `caps` query on pair / snapshot / rooms / WS,
         * and the WS `hello` frame):
         * - GOXF `open-platforms`: decodes any platform id (PlatformIdSerializer → UNKNOWN), so it may send
         *   gemini/external; `sessions-widgets` (#94) and `mcp-control` (#96).
         * - upstream `orca-platform-v1`: decodes Orca bots/accounts/room members.
         * - `room-create-v1`: creates collaboration rooms when echoed back.
         * - `decisions-v1` + `secret-input-v1`: unified Decision Inbox quick replies
         *   and masked DS Bot secret input.
         * - `extended-platforms-v1`: decodes Qwen/Doubao/Gemini/Today platforms.
         * - `room-memory-v1`: decodes room `memory` / `promptBudget` / `branchOrigin` / `references`.
         * - `snapshot-patch-v1`: applies `snapshot_patch` deltas with epoch/revision checks.
         * - `live-runs-v1`: decodes `activeRuns` and stops live runs via `/live-runs/:runId/stop`.
         * GOXF caps come first; the upstream list ([MOBILE_CLIENT_CAPABILITIES]) follows unchanged.
         */
        val GOXF_CAPABILITIES: List<String> = listOf("open-platforms", "sessions-widgets", "mcp-control")
        val CLIENT_CAPABILITIES: List<String> = GOXF_CAPABILITIES + MOBILE_CLIENT_CAPABILITIES
        const val CAPS_HEADER = "X-BotArk-Caps"
        val CAPS: String = CLIENT_CAPABILITIES.joinToString(",")
        val CAPS_QUERY: String = "caps=$CAPS"
        const val WS_PING_INTERVAL_SECONDS = 15L

        /** Surface-safe close summary: never includes URLs, tokens, or LAN IPs from exception messages. */
        internal fun describeWebSocketDisconnect(
            closeCode: Int,
            closeReason: String? = null,
            error: Throwable? = null,
            httpStatus: Int? = null
        ): String {
            val label = when (closeCode) {
                1000 -> " (normal)"
                1001 -> " (going away)"
                1002 -> " (protocol error)"
                1006 -> " (abnormal)"
                1007 -> " (invalid payload)"
                1008 -> " (policy violation)"
                1009 -> " (message too big)"
                1011 -> " (server error)"
                4001 -> " (revoked)"
                else -> ""
            }
            val parts = mutableListOf("close=$closeCode$label")
            if (httpStatus != null) parts.add("HTTP $httpStatus")
            if (error != null) parts.add(error.javaClass.simpleName)
            if (closeReason == "Revoked" || closeReason == "client_disconnect") parts.add(closeReason)
            return parts.joinToString(" · ")
        }
    }

    private val json = Json {
        ignoreUnknownKeys = true
        coerceInputValues = true
    }
    private val jsonMedia = "application/json; charset=utf-8".toMediaType()

    private val probeClient = OkHttpClient.Builder()
        .connectTimeout(2500, TimeUnit.MILLISECONDS)
        .readTimeout(2500, TimeUnit.MILLISECONDS)
        .build()

    // Dedicated WS client: HTTP readTimeout(30s) must never kill an idle live socket,
    // and 15s protocol pings align with the desktop heartbeat (#210).
    internal val wsClient: OkHttpClient = client.newBuilder()
        .readTimeout(0, TimeUnit.MILLISECONDS)
        .pingInterval(WS_PING_INTERVAL_SECONDS, TimeUnit.SECONDS)
        .build()

    @Volatile
    private var activeSocket: WebSocket? = null

    /**
     * Probes all LAN / Hotspot / Tailscale IPs in parallel and returns the first healthy host.
     */
    suspend fun probeBestHost(hosts: List<String>, port: Int): String? = coroutineScope {
        val candidates = hosts.distinct()
        val deferred = candidates.map { host ->
            async(Dispatchers.IO) {
                val req = Request.Builder()
                    .url("${HostRouting.httpBase(host, port)}/api/mobile/v1/ping")
                    .get()
                    .build()
                runCatching {
                    probeClient.newCall(req).execute().use { resp ->
                        if (!resp.isSuccessful) return@use null
                        val body = resp.body?.string().orEmpty()
                        val obj = json.decodeFromString<JsonObject>(body)
                        if (obj["ok"]?.jsonPrimitive?.booleanOrNull == true) host else null
                    }
                }.getOrNull()
            }
        }
        deferred.awaitAll().firstOrNull { it != null }
    }

    // NOTE: the bridge scheme is intentionally always plain http/ws here.
    // Guessing TLS from the port number was removed at maintainer request;
    // an explicit scheme from pairing will land in a dedicated PR.

    internal fun pairUrl(host: String, port: Int): String =
        "${HostRouting.httpBase(host, port)}/api/mobile/v1/pair?$CAPS_QUERY"

    internal fun snapshotUrl(desktop: PairedDesktopInfo): String =
        "${HostRouting.httpBase(desktop.activeHost, desktop.port)}/api/mobile/v1/snapshot?$CAPS_QUERY"

    internal fun webSocketUrl(desktop: PairedDesktopInfo): String =
        "${HostRouting.wsBase(desktop.activeHost, desktop.port)}/api/mobile/v1/ws?token=${desktop.deviceToken}&$CAPS_QUERY"

    // `?caps=` is required on POST /rooms too: the desktop filters the 201 room echo
    // (extended-platform member platformIds, memory, promptBudget) by advertised caps.
    internal fun createRoomUrl(desktop: PairedDesktopInfo): String =
        "${HostRouting.httpBase(desktop.activeHost, desktop.port)}/api/mobile/v1/rooms?$CAPS_QUERY"

    internal fun helloFrame(): String =
        json.encodeToString(WsHelloFrame(type = "hello", capabilities = CLIENT_CAPABILITIES))

    // GOXF: built on HostRouting.httpBase so the decision also goes through the #95 relay (https) route.
    internal fun decisionUrl(desktop: PairedDesktopInfo, decisionId: String): String =
        HostRouting.httpBase(desktop.activeHost, desktop.port).toHttpUrl().newBuilder()
            .addPathSegments("api/mobile/v1/decisions")
            .addPathSegment(decisionId)
            .addPathSegment("decide")
            .build()
            .toString()

    internal fun stopLiveRunUrl(desktop: PairedDesktopInfo, runId: String): String =
        // GOXF: HostRouting so it also works over the #95 relay (https) route.
        HostRouting.httpBase(desktop.activeHost, desktop.port).toHttpUrl().newBuilder()
            .addPathSegments("api/mobile/v1/live-runs")
            .addPathSegment(runId)
            .addPathSegment("stop")
            .build()
            .toString()

    internal fun promptTemplatesUrl(desktop: PairedDesktopInfo): String =
        // GOXF: HostRouting so it also works over the #95 relay (https) route.
        HostRouting.httpBase(desktop.activeHost, desktop.port).toHttpUrl().newBuilder()
            .addPathSegments("api/mobile/v1/prompt-templates")
            .build()
            .toString()

    // `?caps=` is required on /export: the desktop derives `allowedPlatforms` from the
    // per-request caps (or X-Botark-Capabilities) and 404s Orca / Qwen / Doubao /
    // Today / Gemini bots when the client does not advertise those platforms.
    internal fun exportBotUrl(desktop: PairedDesktopInfo, botId: String, format: String): String =
        // GOXF: HostRouting so it also works over the #95 relay (https) route.
        HostRouting.httpBase(desktop.activeHost, desktop.port).toHttpUrl().newBuilder()
            .addPathSegments("api/mobile/v1/bots")
            .addPathSegment(botId)
            .addPathSegment("export")
            .addQueryParameter("format", format)
            .addQueryParameter("caps", CLIENT_CAPABILITIES.joinToString(","))
            .build()
            .toString()

    internal fun exportRoomUrl(desktop: PairedDesktopInfo, roomId: String, format: String): String =
        // GOXF: HostRouting so it also works over the #95 relay (https) route.
        HostRouting.httpBase(desktop.activeHost, desktop.port).toHttpUrl().newBuilder()
            .addPathSegments("api/mobile/v1/rooms")
            .addPathSegment(roomId)
            .addPathSegment("export")
            .addQueryParameter("format", format)
            .addQueryParameter("caps", CLIENT_CAPABILITIES.joinToString(","))
            .build()
            .toString()

    suspend fun pair(
        payload: PairingPayload
    ): Triple<PairedDesktopInfo, WorkspaceSnapshot, List<DirectHermesCredential>> = withContext(Dispatchers.IO) {
        val activeHost = probeBestHost(payload.hosts, payload.port)
            ?: throw DesktopBridgeException(
                tr("无法连接电脑端（${payload.hosts.joinToString(", ")}），请确认在同一 Wi-Fi / Tailscale 下，或电脑端中转已连")
            )

        val deviceName = "${Build.MANUFACTURER.replaceFirstChar { it.uppercase() }} ${Build.MODEL}".trim()
        val bodyJson = json.encodeToString(
            PairRequestBody(
                pairToken = payload.token,
                deviceName = deviceName.ifBlank { "Android" },
                deviceModel = "Android ${Build.VERSION.RELEASE}"
            )
        )

        val req = Request.Builder()
            .url(pairUrl(activeHost, payload.port))
            .header(CAPS_HEADER, CAPS)
            .post(bodyJson.toRequestBody(jsonMedia))
            .build()

        val respBody = client.newCall(req).execute().use { resp ->
            val raw = resp.body?.string().orEmpty()
            val parsed = runCatching { json.decodeFromString<PairApiResponse>(raw) }.getOrNull()
                ?: throw DesktopBridgeException(tr("电脑端返回数据无效（HTTP ${resp.code}）"))
            if (!resp.isSuccessful || !parsed.ok || parsed.deviceId.isNullOrBlank() || parsed.deviceToken.isNullOrBlank()) {
                throw DesktopBridgeException(parsed.message?.let { tr(it) } ?: tr("配对失败（HTTP ${resp.code}）"))
            }
            parsed
        }

        val directCreds = respBody.directCredentialsEnc?.takeIf { it.isNotBlank() }?.let { enc ->
            runCatching {
                val plain = SyncCrypto.decryptAesGcmCombined(enc, payload.key).toString(Charsets.UTF_8)
                json.decodeFromString<List<DirectHermesCredential>>(plain)
            }.getOrDefault(emptyList())
        } ?: emptyList()

        val info = PairedDesktopInfo(
            deviceId = respBody.deviceId!!,
            deviceToken = respBody.deviceToken!!,
            hostName = respBody.hostName ?: payload.name,
            activeHost = activeHost,
            candidateHosts = payload.hosts,
            port = payload.port,
            fingerprint = respBody.fp ?: payload.fp,
            pairedAtMs = System.currentTimeMillis().toDouble(),
            serverCapabilities = respBody.capabilities
        )
        Triple(info, respBody.snapshot ?: WorkspaceSnapshot.EMPTY, directCreds)
    }

    suspend fun fetchSnapshot(desktop: PairedDesktopInfo): WorkspaceSnapshot =
        fetchSnapshotState(desktop).snapshot

    suspend fun fetchSnapshotState(desktop: PairedDesktopInfo): SnapshotFetchResult = withContext(Dispatchers.IO) {
        val req = Request.Builder()
            .url(snapshotUrl(desktop))
            .header("Authorization", "Bearer ${desktop.deviceToken}")
            .header(CAPS_HEADER, CAPS)
            .get()
            .build()

        client.newCall(req).execute().use { resp ->
            if (resp.code == 401) throw DesktopBridgeException(tr("设备授权已失效，请重新扫码"), unauthorized = true)
            if (!resp.isSuccessful) throw DesktopBridgeException(tr("同步失败（HTTP ${resp.code}）"))
            val raw = resp.body?.string().orEmpty()
            val parsed = json.decodeFromString<SnapshotApiResponse>(raw)
            SnapshotFetchResult(
                snapshot = parsed.snapshot ?: WorkspaceSnapshot.EMPTY,
                capabilities = parsed.capabilities.orEmpty(),
                snapshotRevision = parsed.snapshotRevision,
                snapshotEpoch = parsed.snapshotEpoch
            )
        }
    }

    suspend fun sendMessage(
        desktop: PairedDesktopInfo,
        botId: String,
        text: String,
        clientMessageId: String,
        attachments: List<MobileOutboundAttachment> = emptyList(),
        reply: ReplyDraft? = null
    ): String? {
        val body = json.encodeToString(
            MobileSendCommand(
                text = text,
                clientMessageId = clientMessageId,
                attachments = attachments.takeIf { it.isNotEmpty() },
                replyToId = reply?.messageId,
                replyQuote = reply?.quote
            )
        )
        return postCommand(desktop, "bots", botId, "send", failure = tr("发送失败"), body = body.toRequestBody(jsonMedia))?.messageId
    }

    suspend fun stopGeneration(desktop: PairedDesktopInfo, botId: String) {
        postCommand(desktop, "bots", botId, "stop", failure = tr("停止生成失败"))
    }

    /** Desktop re-delivers a failed / unanswered message in place (no duplicate bubble). */
    suspend fun retryMessage(desktop: PairedDesktopInfo, botId: String, messageId: String) {
        postCommand(desktop, "bots", botId, "messages", messageId, "retry", failure = "重发失败")
    }

    /** #92 撤回: desktop stops the turn, hides the bubble and notes the next send (goxfRecall). */
    suspend fun recallMessage(desktop: PairedDesktopInfo, botId: String, messageId: String) {
        postCommand(desktop, "bots", botId, "messages", messageId, "recall", failure = "撤回失败")
    }

    suspend fun startNewSession(desktop: PairedDesktopInfo, botId: String) {
        postCommand(desktop, "bots", botId, "new-session", failure = tr("新建会话失败"))
    }

    suspend fun sendRoomMessage(
        desktop: PairedDesktopInfo,
        roomId: String,
        text: String,
        clientMessageId: String
    ): String? {
        val body = json.encodeToString(
            MobileSendCommand(text = text, clientMessageId = clientMessageId)
        )
        return postCommand(desktop, "rooms", roomId, "send", failure = tr("发送失败"), body = body.toRequestBody(jsonMedia))?.messageId
    }

    suspend fun stopRoom(desktop: PairedDesktopInfo, roomId: String) {
        postCommand(desktop, "rooms", roomId, "stop", failure = tr("停止协作失败"))
    }

    /** Sends an assistant reply from a branched room back to its parent room as a conclusion. */
    suspend fun sendConclusion(desktop: PairedDesktopInfo, roomId: String, messageId: String) {
        val body = json.encodeToString(SendConclusionBody(messageId = messageId))
        postCommand(
            desktop, "rooms", roomId, "send-conclusion",
            failure = tr("发送结论到主群失败"), body = body.toRequestBody(jsonMedia)
        )
    }

    suspend fun createRoom(
        desktop: PairedDesktopInfo,
        request: CreateRoomRequest
    ): CreateRoomApiResponse = withContext(Dispatchers.IO) {
        val body = json.encodeToString(request).toRequestBody(jsonMedia)
        val req = Request.Builder()
            .url(createRoomUrl(desktop))
            .header("Authorization", "Bearer ${desktop.deviceToken}")
            .post(body)
            .build()
        client.newCall(req).execute().use { resp ->
            if (resp.code == 401) throw DesktopBridgeException(tr("授权已失效"), unauthorized = true)
            val payload = runCatching {
                json.decodeFromString<CreateRoomApiResponse>(resp.body?.string().orEmpty())
            }.getOrNull()
            if (!resp.isSuccessful || payload == null || !payload.ok || payload.roomId.isNullOrBlank()) {
                throw DesktopBridgeException(payload?.message?.let { tr(it) } ?: tr("创建协作群失败（HTTP ${resp.code}）"))
            }
            payload
        }
    }

    /** #94: the desktop answers with the first decision (ours, or the desktop's if it was quicker). */
    suspend fun decideApproval(
        desktop: PairedDesktopInfo,
        accountId: String,
        platformId: PlatformId,
        approvalId: String,
        decision: String
    ): InteractionResponse {
        val body = json.encodeToString(ApprovalDecisionBody(platformId.wireId, decision))
        return call<InteractionResponse>(desktop, "POST", listOf("approvals", accountId, approvalId), failure = "审批提交失败", body = body)
    }

    /** #94 past sessions, newest first; [offset] from the previous page's nextOffset. */
    suspend fun listSessions(desktop: PairedDesktopInfo, botId: String, offset: Int, query: String): SessionsPage =
        call(desktop, "GET", listOf("bots", botId, "sessions"), failure = "读取历史会话失败",
            params = mapOf("offset" to "$offset", "limit" to "20", "q" to query))

    /** #94 one session's history; [before] = the previous page's start (null: newest page). */
    suspend fun loadHistory(desktop: PairedDesktopInfo, botId: String, sessionId: String, before: Int?): HistoryPage =
        call(desktop, "GET", listOf("bots", botId, "sessions", sessionId, "messages"), failure = "读取会话记录失败",
            params = buildMap { put("limit", "40"); if (before != null) put("before", "$before") })

    /** #94: tell the desktop which session this phone looks at (null: back to the current one). */
    suspend fun setViewing(desktop: PairedDesktopInfo, botId: String, sessionId: String?) {
        call<InteractionResponse>(desktop, "POST", listOf("bots", botId, "viewing"), failure = "同步会话失败",
            body = if (sessionId == null) "{}" else json.encodeToString(mapOf("sessionId" to sessionId)))
    }

    suspend fun pickOption(desktop: PairedDesktopInfo, botId: String, messageId: String, widgetId: String, text: String, index: Int): InteractionResponse =
        call(desktop, "POST", listOf("bots", botId, "messages", messageId, "options", widgetId), failure = "选择没有送到电脑",
            body = json.encodeToString(OptionPickBody(text, index)))

    /** #96 MCP 控制. The desktop refuses (403) any change a phone may not make. */
    suspend fun mcpState(desktop: PairedDesktopInfo): McpResponse = call(desktop, "GET", listOf("mcp"), failure = "读取 MCP 状态失败")

    suspend fun mcpToken(desktop: PairedDesktopInfo): String =
        call<McpResponse>(desktop, "GET", listOf("mcp", "token"), failure = "读取口令失败").token ?: throw DesktopBridgeException("读取口令失败")

    suspend fun mcpSettings(desktop: PairedDesktopInfo, patch: Map<String, JsonPrimitive>): McpResponse =
        call(desktop, "POST", listOf("mcp", "settings"), failure = "改设置失败", body = json.encodeToString(JsonObject(patch)))

    suspend fun mcpRotate(desktop: PairedDesktopInfo): McpResponse = call(desktop, "POST", listOf("mcp", "token", "rotate"), failure = "换口令失败")

    suspend fun mcpDisconnect(desktop: PairedDesktopInfo, clientId: String): McpResponse =
        call(desktop, "POST", listOf("mcp", "clients", clientId, "disconnect"), failure = "断开失败")

    suspend fun mcpConfirm(desktop: PairedDesktopInfo, id: String, allow: Boolean, quiet: Boolean): McpResponse =
        call(desktop, "POST", listOf("mcp", "confirm", id), failure = "确认没有送到电脑",
            body = json.encodeToString(JsonObject(mapOf("allow" to JsonPrimitive(allow), "quiet" to JsonPrimitive(quiet)))))

    private suspend inline fun <reified T> call(
        desktop: PairedDesktopInfo,
        method: String,
        path: List<String>,
        failure: String,
        params: Map<String, String> = emptyMap(),
        body: String? = null
    ): T = withContext(Dispatchers.IO) {
        val url = HostRouting.httpBase(desktop.activeHost, desktop.port).toHttpUrl().newBuilder()
            .addPathSegments("api/mobile/v1")
            .apply { path.forEach { addPathSegment(it) }; params.forEach { (k, v) -> addQueryParameter(k, v) } }
            .build()
        val req = Request.Builder().url(url)
            .header("Authorization", "Bearer ${desktop.deviceToken}")
            .header(CAPS_HEADER, CAPS)
            .method(method, body?.toRequestBody(jsonMedia) ?: if (method == "POST") ByteArray(0).toRequestBody() else null)
            .build()
        client.newCall(req).execute().use { resp ->
            if (resp.code == 401) throw DesktopBridgeException("授权已失效", unauthorized = true)
            val raw = resp.body?.string().orEmpty()
            val err = runCatching { json.decodeFromString<DesktopCommandResponse>(raw) }.getOrNull()
            if (resp.code == 404 && (err == null || err.message == "Not found")) throw DesktopBridgeException("电脑端版本较旧，请先更新电脑端")
            if (!resp.isSuccessful) throw DesktopBridgeException(err?.message ?: "$failure（HTTP ${resp.code}）")
            runCatching { json.decodeFromString<T>(raw.ifBlank { "{}" }) }.getOrElse { throw DesktopBridgeException(failure) }
        }
    }

    suspend fun decideDecision(
        desktop: PairedDesktopInfo,
        decisionId: String,
        optionId: String,
        clientRequestId: String,
        secretValue: String? = null,
        secretScope: String? = null
    ): DecideDecisionApiResponse = withContext(Dispatchers.IO) {
        val body = json.encodeToString(DecideDecisionRequest(optionId, clientRequestId, secretValue, secretScope))
            .toRequestBody(jsonMedia)
        val req = Request.Builder()
            .url(decisionUrl(desktop, decisionId))
            .header("Authorization", "Bearer ${desktop.deviceToken}")
            .header(CAPS_HEADER, CAPS)
            .post(body)
            .build()
        client.newCall(req).execute().use { resp ->
            if (resp.code == 401) throw DesktopBridgeException(tr("设备授权已失效，请重新扫码"), unauthorized = true)
            val payload = runCatching {
                json.decodeFromString<DecideDecisionApiResponse>(resp.body?.string().orEmpty())
            }.getOrNull()
            if (!resp.isSuccessful || payload == null || !payload.ok) {
                throw DesktopBridgeException(payload?.message ?: tr("决策提交失败（HTTP ${resp.code}）"))
            }
            payload
        }
    }

    /** Stops an active bot or room run (`POST /api/mobile/v1/live-runs/:runId/stop`, empty body). */
    suspend fun stopLiveRun(desktop: PairedDesktopInfo, runId: String): StopLiveRunApiResponse = withContext(Dispatchers.IO) {
        val req = Request.Builder()
            .url(stopLiveRunUrl(desktop, runId))
            .header("Authorization", "Bearer ${desktop.deviceToken}")
            .post(ByteArray(0).toRequestBody())
            .build()
        client.newCall(req).execute().use { resp ->
            if (resp.code == 401) throw DesktopBridgeException(tr("授权已失效"), unauthorized = true)
            val payload = runCatching {
                json.decodeFromString<StopLiveRunApiResponse>(resp.body?.string().orEmpty())
            }.getOrNull()
            if (resp.code == 404 || payload?.code == "run_not_found") {
                // Desktop sends an English-only "Live run not found"; keep the UI localized.
                throw DesktopBridgeException(
                    tr("该运行已结束"),
                    code = payload?.code ?: "run_not_found"
                )
            }
            if (!resp.isSuccessful || payload == null || !payload.ok) {
                throw DesktopBridgeException(
                    tr("停止运行失败（HTTP ${resp.code}）"),
                    code = payload?.code
                )
            }
            payload
        }
    }

    /** Fetches the desktop prompt template library (`GET /api/mobile/v1/prompt-templates`). */
    suspend fun fetchPromptTemplates(desktop: PairedDesktopInfo): List<SyncedPromptTemplate> = withContext(Dispatchers.IO) {
        val req = Request.Builder()
            .url(promptTemplatesUrl(desktop))
            .header("Authorization", "Bearer ${desktop.deviceToken}")
            .get()
            .build()
        client.newCall(req).execute().use { resp ->
            if (resp.code == 401) throw DesktopBridgeException(tr("授权已失效"), unauthorized = true)
            val payload = runCatching {
                json.decodeFromString<PromptTemplatesApiResponse>(resp.body?.string().orEmpty())
            }.getOrNull()
            if (!resp.isSuccessful || payload == null || !payload.ok) {
                throw DesktopBridgeException(
                    payload?.message?.let { tr(it) } ?: tr("获取提示词模板失败（HTTP ${resp.code}）"),
                    code = payload?.code
                )
            }
            payload.templates
        }
    }

    suspend fun exportBot(desktop: PairedDesktopInfo, botId: String, format: String): TranscriptExportApiResponse =
        fetchTranscriptExport(exportBotUrl(desktop, botId, format), desktop)

    suspend fun exportRoom(desktop: PairedDesktopInfo, roomId: String, format: String): TranscriptExportApiResponse =
        fetchTranscriptExport(exportRoomUrl(desktop, roomId, format), desktop)

    private suspend fun fetchTranscriptExport(
        url: String,
        desktop: PairedDesktopInfo
    ): TranscriptExportApiResponse = withContext(Dispatchers.IO) {
        val req = Request.Builder()
            .url(url)
            .header("Authorization", "Bearer ${desktop.deviceToken}")
            .get()
            .build()
        client.newCall(req).execute().use { resp ->
            if (resp.code == 401) throw DesktopBridgeException(tr("授权已失效"), unauthorized = true)
            val payload = runCatching {
                json.decodeFromString<TranscriptExportApiResponse>(resp.body?.string().orEmpty())
            }.getOrNull()
            if (!resp.isSuccessful || payload == null || !payload.ok) {
                throw DesktopBridgeException(
                    payload?.message?.let { tr(it) } ?: tr("导出对话失败（HTTP ${resp.code}）"),
                    code = payload?.code
                )
            }
            payload
        }
    }

    private suspend fun postCommand(
        desktop: PairedDesktopInfo,
        vararg path: String,
        failure: String,
        body: RequestBody = ByteArray(0).toRequestBody()
    ) = withContext(Dispatchers.IO) {
        val url = HostRouting.httpBase(desktop.activeHost, desktop.port).toHttpUrl().newBuilder()
            .addPathSegments("api/mobile/v1")
            .apply { path.forEach { addPathSegment(it) } }
            .build()
        val req = Request.Builder()
            .url(url)
            .header("Authorization", "Bearer ${desktop.deviceToken}")
            .post(body)
            .build()
        client.newCall(req).execute().use { resp ->
            if (resp.code == 401) throw DesktopBridgeException(tr("授权已失效"), unauthorized = true)
            val payload = runCatching {
                json.decodeFromString<DesktopCommandResponse>(resp.body?.string().orEmpty())
            }.getOrNull()
            if (!resp.isSuccessful) throw DesktopBridgeException(payload?.message?.let { tr(it) } ?: "$failure（HTTP ${resp.code}）")
            payload
        }
    }

    fun connectWebSocket(
        desktop: PairedDesktopInfo,
        onOpen: () -> Unit = {},
        onEvent: (MobileWsEnvelope) -> Unit,
        onDisconnect: (String) -> Unit
    ) {
        disconnectWebSocket()
        val req = Request.Builder()
            .url(webSocketUrl(desktop))
            .build()
        activeSocket = wsClient.newWebSocket(req, object : WebSocketListener() {
            override fun onOpen(webSocket: WebSocket, response: Response) {
                if (activeSocket === webSocket) {
                    // Idempotent capability upgrade (caps are also in the query string).
                    webSocket.send(helloFrame())
                    onOpen()
                }
            }

            override fun onMessage(webSocket: WebSocket, text: String) {
                if (activeSocket !== webSocket) return
                runCatching { json.decodeFromString<MobileWsEnvelope>(text) }
                    .onSuccess(onEvent)
            }

            override fun onClosing(webSocket: WebSocket, code: Int, reason: String) {
                webSocket.close(code, null)
            }

            override fun onClosed(webSocket: WebSocket, code: Int, reason: String) {
                if (activeSocket === webSocket) {
                    activeSocket = null
                    onDisconnect(describeWebSocketDisconnect(closeCode = code, closeReason = reason))
                }
            }

            override fun onFailure(webSocket: WebSocket, t: Throwable, response: Response?) {
                if (activeSocket === webSocket) {
                    activeSocket = null
                    onDisconnect(
                        describeWebSocketDisconnect(
                            closeCode = 1006,
                            error = t,
                            httpStatus = response?.code
                        )
                    )
                }
            }
        })
    }

    fun disconnectWebSocket() {
        activeSocket?.close(1000, "client_disconnect")
        activeSocket = null
    }
}
