package org.scratchjr.android.utils

import java.net.URI

object WebSecurityUtils {
    const val APP_ASSET_HOST = "appassets.androidplatform.net"

    fun isAppAssetHost(host: String?): Boolean {
        if (host == null) return false
        return host.equals(APP_ASSET_HOST, ignoreCase = true)
    }

    fun isAppAssetOrigin(urlString: String?): Boolean {
        if (urlString.isNullOrBlank()) return false
        return try {
            val uri = URI(urlString)
            uri.scheme != null &&
                uri.scheme.equals("https", ignoreCase = true) &&
                isAppAssetHost(uri.host) &&
                uri.userInfo == null &&
                (uri.port == -1 || uri.port == 443)
        } catch (_: Exception) {
            false
        }
    }

    fun isAppAssetUrl(urlString: String?): Boolean {
        if (!isAppAssetOrigin(urlString)) return false
        return try {
            val uri = URI(urlString)
            val rawPath = uri.rawPath ?: return false
            val lowerRawPath = rawPath.lowercase()
            if (rawPath.contains("..") ||
                rawPath.contains("\\") ||
                lowerRawPath.contains("%2e") ||
                lowerRawPath.contains("%5c")
            ) {
                return false
            }
            val normalizedPath = uri.normalize().path ?: return false
            normalizedPath.startsWith("/assets/")
        } catch (_: Exception) {
            false
        }
    }
}
