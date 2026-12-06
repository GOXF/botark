package com.qybaihe.botark

import com.qybaihe.botark.model.HostRoute
import com.qybaihe.botark.model.HostRouting
import com.qybaihe.botark.model.MobileWsEnvelope
import com.qybaihe.botark.model.PairedDesktopInfo
import kotlinx.serialization.json.Json
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Test

class HostRoutingTest {
    private val json = Json { ignoreUnknownKeys = true }
    private val desktop = PairedDesktopInfo(
        deviceId = "d",
        deviceToken = "t",
        hostName = "Desk",
        activeHost = "192.168.1.20",
        candidateHosts = listOf("192.168.1.20"),
        port = 19472,
        fingerprint = "ABCD-1234",
        pairedAtMs = 0.0
    )

    @Test
    fun classifiesRoutes() {
        assertEquals(HostRoute.WIFI, HostRouting.routeOf("192.168.1.20"))
        assertEquals(HostRoute.WIFI, HostRouting.routeOf("10.0.0.8"))
        assertEquals(HostRoute.WIFI, HostRouting.routeOf("172.20.1.2"))
        assertEquals(HostRoute.TAILSCALE, HostRouting.routeOf("100.80.1.2"))
        assertEquals(HostRoute.OTHER, HostRouting.routeOf("100.128.0.1"))
        assertEquals(HostRoute.OTHER, HostRouting.routeOf("203.0.113.9"))
    }

    @Test
    fun mergeAddsNewTailscaleHostAndKeepsOldOnes() {
        val merged = HostRouting.mergeHosts(desktop, listOf("192.168.1.20", "100.80.1.2"))!!
        assertEquals(listOf("192.168.1.20", "100.80.1.2"), merged.candidateHosts)
        assertEquals("192.168.1.20", merged.activeHost)

        val moved = HostRouting.mergeHosts(merged, listOf("192.168.1.33", "100.80.1.2", " "))!!
        assertEquals(listOf("192.168.1.33", "100.80.1.2", "192.168.1.20"), moved.candidateHosts)
    }

    @Test
    fun mergeIgnoresEmptyOrUnchangedPushes() {
        assertNull(HostRouting.mergeHosts(desktop, emptyList()))
        assertNull(HostRouting.mergeHosts(desktop, listOf("", "  ")))
        assertNull(HostRouting.mergeHosts(desktop, listOf("192.168.1.20")))
    }

    @Test
    fun mergeCapsCandidates() {
        val many = (1..12).map { "10.0.0.$it" }
        val merged = HostRouting.mergeHosts(desktop, many)!!
        assertEquals(HostRouting.MAX_CANDIDATES, merged.candidateHosts.size)
        assertEquals("10.0.0.1", merged.candidateHosts.first())
    }

    @Test
    fun probeOrderPrefersWifiThenTailscale() {
        val d = desktop.copy(activeHost = "100.80.1.2", candidateHosts = listOf("100.80.1.2", "192.168.1.20"))
        assertEquals(listOf("192.168.1.20", "100.80.1.2"), HostRouting.probeOrder(d))
    }

    @Test
    fun decodesHostsFrameAndToleratesExtraFields() {
        val env = json.decodeFromString<MobileWsEnvelope>(
            """{"type":"hosts","hosts":["192.168.1.20","100.80.1.2"],"entries":[{"host":"100.80.1.2","kind":"tailscale"}],"port":19472}"""
        )
        assertEquals("hosts", env.type)
        assertEquals(listOf("192.168.1.20", "100.80.1.2"), env.hosts)
        val unknown = json.decodeFromString<MobileWsEnvelope>("""{"type":"future_thing","whatever":1}""")
        assertEquals("future_thing", unknown.type)
        assertNull(unknown.hosts)
    }
}
