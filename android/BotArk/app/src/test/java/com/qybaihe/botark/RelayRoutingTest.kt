package com.qybaihe.botark

import com.qybaihe.botark.model.HostRoute
import com.qybaihe.botark.model.HostRouting
import com.qybaihe.botark.model.PairedDesktopInfo
import com.qybaihe.botark.model.PairingPayload
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test

/** #95 方案 B: the relay address `wss://…` sorts last and builds https / wss URLs on port 443. */
class RelayRoutingTest {
    private val relay = "wss://botark-m.haisiku.com"
    private val desktop = PairedDesktopInfo(
        deviceId = "d",
        deviceToken = "t",
        hostName = "Desk",
        activeHost = relay,
        candidateHosts = listOf(relay, "100.80.1.2", "192.168.1.20"),
        port = 19472,
        fingerprint = "ABCD-1234",
        pairedAtMs = 0.0
    )

    @Test
    fun classifiesRelay() {
        assertEquals(HostRoute.RELAY, HostRouting.routeOf(relay))
        assertEquals(HostRoute.RELAY, HostRouting.routeOf("https://botark-m.haisiku.com"))
        assertEquals("中转", HostRouting.routeOf(relay).label)
        assertTrue(HostRouting.isRelay(relay))
        assertFalse(HostRouting.isRelay("192.168.1.20"))
    }

    @Test
    fun probeOrderIsWifiThenTailscaleThenRelay() {
        assertEquals(listOf("192.168.1.20", "100.80.1.2", relay), HostRouting.probeOrder(desktop))
        assertEquals(listOf("192.168.1.20", "100.80.1.2"), HostRouting.directProbeOrder(desktop))
    }

    @Test
    fun relayOnlyDesktopStillProbesRelay() {
        val only = desktop.copy(candidateHosts = listOf(relay))
        assertEquals(listOf(relay), HostRouting.probeOrder(only))
        assertTrue(HostRouting.directProbeOrder(only).isEmpty())
    }

    @Test
    fun buildsUrlsPerRoute() {
        assertEquals("https://botark-m.haisiku.com", HostRouting.httpBase(relay, 19472))
        assertEquals("wss://botark-m.haisiku.com", HostRouting.wsBase(relay, 19472))
        assertEquals("wss://botark-m.haisiku.com", HostRouting.wsBase("$relay/", 19472))
        assertEquals("http://192.168.1.20:19472", HostRouting.httpBase("192.168.1.20", 19472))
        assertEquals("ws://100.80.1.2:19472", HostRouting.wsBase("100.80.1.2", 19472))
        assertEquals("botark-m.haisiku.com", HostRouting.displayAddress(relay, 19472))
        assertEquals("192.168.1.20:19472", HostRouting.displayAddress("192.168.1.20", 19472))
    }

    @Test
    fun pairingQrCarriesRelayHost() {
        val uri = "botark://pair?v=1&hosts=192.168.1.20%2Cwss%3A%2F%2Fbotark-m.haisiku.com&port=19472&token=tok&key=k&name=Desk&fp=AB"
        val payload = PairingPayload.parse(uri)!!
        assertEquals(listOf("192.168.1.20", relay), payload.hosts)
    }

    @Test
    fun hostsPushKeepsRelayCandidate() {
        val wifiOnly = desktop.copy(activeHost = "192.168.1.20", candidateHosts = listOf("192.168.1.20"))
        val merged = HostRouting.mergeHosts(wifiOnly, listOf("192.168.1.20", relay))!!
        assertEquals(listOf("192.168.1.20", relay), merged.candidateHosts)
        assertEquals("192.168.1.20", HostRouting.probeOrder(merged).first())
    }
}
