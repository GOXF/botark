package com.qybaihe.botark.model

/** How the phone reaches a desktop address. Matches the desktop's wifi / tailscale / other kinds. */
enum class HostRoute(val label: String, val rank: Int) {
    WIFI("Wi-Fi", 0),
    OTHER("其他网络", 1),
    TAILSCALE("Tailscale", 2)
}

object HostRouting {
    const val MAX_CANDIDATES = 8
    private val tailscaleCgnat = Regex("^100\\.(6[4-9]|[7-9]\\d|1[0-1]\\d|12[0-7])\\.")
    private val private172 = Regex("^172\\.(1[6-9]|2\\d|3[0-1])\\.")

    fun routeOf(host: String): HostRoute = when {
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

    /** Addresses to probe, preferring Wi-Fi over Tailscale so the phone moves back to LAN when it can. */
    fun probeOrder(desktop: PairedDesktopInfo): List<String> =
        (listOf(desktop.activeHost) + desktop.candidateHosts)
            .filter { it.isNotBlank() }
            .distinct()
            .sortedBy { routeOf(it).rank }
}
