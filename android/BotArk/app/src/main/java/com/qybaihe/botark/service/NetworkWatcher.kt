package com.qybaihe.botark.service

import android.content.Context
import android.net.ConnectivityManager
import android.net.Network
import android.net.NetworkCapabilities

/**
 * Calls [onChange] when the phone's default network switches (Wi-Fi ⇄ mobile data, VPN up/down),
 * so the app can re-probe the desktop right away instead of waiting for the socket to time out.
 * The first network seen after [start] is the baseline and does not trigger.
 */
class NetworkWatcher(context: Context, private val onChange: () -> Unit) {
    private val cm = context.getSystemService(ConnectivityManager::class.java)
    private var lastKey: String? = null
    private var registered = false

    private val callback = object : ConnectivityManager.NetworkCallback() {
        override fun onAvailable(network: Network) = report(network, cm?.getNetworkCapabilities(network))

        override fun onCapabilitiesChanged(network: Network, caps: NetworkCapabilities) = report(network, caps)

        override fun onLost(network: Network) {
            synchronized(this@NetworkWatcher) {
                if (lastKey?.startsWith("$network|") == true) lastKey = LOST
            }
        }
    }

    private fun report(network: Network, caps: NetworkCapabilities?) {
        val key = "$network|${transports(caps)}"
        val changed = synchronized(this) {
            val prev = lastKey
            lastKey = key
            prev != null && prev != key
        }
        if (changed) onChange()
    }

    private fun transports(caps: NetworkCapabilities?): String {
        if (caps == null) return "none"
        return listOf(
            NetworkCapabilities.TRANSPORT_WIFI to "wifi",
            NetworkCapabilities.TRANSPORT_CELLULAR to "cell",
            NetworkCapabilities.TRANSPORT_ETHERNET to "eth",
            NetworkCapabilities.TRANSPORT_VPN to "vpn"
        ).filter { caps.hasTransport(it.first) }.joinToString("+") { it.second }
    }

    fun start() {
        if (registered || cm == null) return
        registered = runCatching { cm.registerDefaultNetworkCallback(callback) }.isSuccess
    }

    fun stop() {
        if (!registered) return
        runCatching { cm?.unregisterNetworkCallback(callback) }
        registered = false
        synchronized(this) { lastKey = null }
    }

    private companion object {
        const val LOST = "lost"
    }
}
