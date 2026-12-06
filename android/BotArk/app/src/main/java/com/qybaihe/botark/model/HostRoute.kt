package com.qybaihe.botark.model

/** How the phone reaches a desktop address. Matches the desktop's wifi / tailscale / relay / other kinds. */
enum class HostRoute(val label: String, val rank: Int) {
    WIFI("Wi-Fi", 0),
    OTHER("其他网络", 1),
    TAILSCALE("Tailscale", 2),
    /** #95 方案 B: `wss://relay-domain` — the desktop's frpc tunnel through the server. Last resort. */
    RELAY("中转", 3)
}

object HostRouting {
    const val MAX_CANDIDATES = 8
    /** While on the relay, how often to check whether a direct route is back. */
    const val DIRECT_PROBE_INTERVAL_MS = 60_000L
    private val tailscaleCgnat = Regex("^100\\.(6[4-9]|[7-9]\\d|1[0-1]\\d|12[0-7])\\.")
    private val private172 = Regex("^172\\.(1[6-9]|2\\d|3[0-1])\\.")

    fun isRelay(host: String): Boolean = host.startsWith("wss://", ignoreCase = true) || host.startsWith("https://", ignoreCase = true)

    fun routeOf(host: String): HostRoute = when {
        isRelay(host) -> HostRoute.RELAY
        tailscaleCgnat.containsMatchIn(host) -> HostRoute.TAILSCALE
        host.startsWith("192.168.") || host.startsWith("10.") || private172.containsMatchIn(host) -> HostRoute.WIFI
        else -> HostRoute.OTHER
    }

    /**
     * Merge a desktop `hosts` push into the saved candidates: pushed addresses first (desktop order),
     * then older ones it no longer lists, capped at [MAX_CANDIDATES]. Returns null when nothing changes.
     */
    fun mergeHosts(desktop: PairedDesktopInfo, pushed: List<String>): PairedDesktopInfo? {
        val fresh = pushed.map { it.trim() }.filter { it.isNotEmpty() }.distinct()
        if (fresh.isEmpty()) return null
        val merged = (fresh + desktop.candidateHosts.filter { it !in fresh }).take(MAX_CANDIDATES)
        if (merged == desktop.candidateHosts) return null
        return desktop.copy(candidateHosts = merged)
    }

    /** `https://relay` for a relay address (TLS ends at the server, port 443), else `http://ip:port`. */
    fun httpBase(host: String, port: Int): String =
        if (isRelay(host)) "https://" + host.substringAfter("://").trimEnd('/') else "http://$host:$port"

    fun wsBase(host: String, port: Int): String =
        if (isRelay(host)) "wss://" + host.substringAfter("://").trimEnd('/') else "ws://$host:$port"

    /** What settings shows for the active address. */
    fun displayAddress(host: String, port: Int): String = if (isRelay(host)) host.substringAfter("://").trimEnd('/') else "$host:$port"

    /** Direct (non-relay) addresses, Wi-Fi first: while on the relay the phone checks these to move back. */
    fun directProbeOrder(desktop: PairedDesktopInfo): List<String> = probeOrder(desktop).filter { !isRelay(it) }

    /** Addresses to probe, Wi-Fi > Tailscale > relay, so the phone moves back to a direct route when it can. */
    fun probeOrder(desktop: PairedDesktopInfo): List<String> =
        (listOf(desktop.activeHost) + desktop.candidateHosts)
            .filter { it.isNotBlank() }
            .distinct()
            .sortedBy { routeOf(it).rank }
}
