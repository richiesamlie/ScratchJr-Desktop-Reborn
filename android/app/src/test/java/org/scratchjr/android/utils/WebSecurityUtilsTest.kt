package org.scratchjr.android.utils

import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test

class WebSecurityUtilsTest {

    @Test
    fun `isAppAssetHost returns true for exact and case-insensitive match`() {
        assertTrue(WebSecurityUtils.isAppAssetHost("appassets.androidplatform.net"))
        assertTrue(WebSecurityUtils.isAppAssetHost("APPASSETS.ANDROIDPLATFORM.NET"))
        assertTrue(WebSecurityUtils.isAppAssetHost("AppAssets.AndroidPlatform.Net"))
    }

    @Test
    fun `isAppAssetHost returns false for foreign or null hosts`() {
        assertFalse(WebSecurityUtils.isAppAssetHost(null))
        assertFalse(WebSecurityUtils.isAppAssetHost(""))
        assertFalse(WebSecurityUtils.isAppAssetHost("google.com"))
        assertFalse(WebSecurityUtils.isAppAssetHost("evil-appassets.androidplatform.net"))
        assertFalse(WebSecurityUtils.isAppAssetHost("attacker.com"))
    }

    @Test
    fun `isAppAssetOrigin returns true only for strict https app asset origin`() {
        assertTrue(WebSecurityUtils.isAppAssetOrigin("https://appassets.androidplatform.net"))
        assertTrue(WebSecurityUtils.isAppAssetOrigin("https://appassets.androidplatform.net/"))
        assertTrue(WebSecurityUtils.isAppAssetOrigin("https://appassets.androidplatform.net:443/assets/www/index.html"))

        assertFalse(WebSecurityUtils.isAppAssetOrigin(null))
        assertFalse(WebSecurityUtils.isAppAssetOrigin(""))
        assertFalse(WebSecurityUtils.isAppAssetOrigin("http://appassets.androidplatform.net/"))
        assertFalse(WebSecurityUtils.isAppAssetOrigin("https://appassets.androidplatform.net:8443/assets/www/index.html"))
        assertFalse(WebSecurityUtils.isAppAssetOrigin("https://user@appassets.androidplatform.net/assets/www/index.html"))
        assertFalse(WebSecurityUtils.isAppAssetOrigin("https://evil-appassets.androidplatform.net/assets/www/index.html"))
    }

    @Test
    fun `isAppAssetUrl returns true for valid app asset URLs`() {
        assertTrue(WebSecurityUtils.isAppAssetUrl("https://appassets.androidplatform.net/assets/www/index.html"))
        assertTrue(WebSecurityUtils.isAppAssetUrl("https://appassets.androidplatform.net/assets/www/editor.html"))
        assertTrue(WebSecurityUtils.isAppAssetUrl("https://appassets.androidplatform.net:443/assets/www/home.html?back=yes"))
    }

    @Test
    fun `isAppAssetUrl returns false for external URLs, insecure schemes, traversal, and invalid inputs`() {
        assertFalse(WebSecurityUtils.isAppAssetUrl(null))
        assertFalse(WebSecurityUtils.isAppAssetUrl(""))
        assertFalse(WebSecurityUtils.isAppAssetUrl("http://appassets.androidplatform.net/assets/www/index.html"))
        assertFalse(WebSecurityUtils.isAppAssetUrl("https://appassets.androidplatform.net/foo"))
        assertFalse(WebSecurityUtils.isAppAssetUrl("https://appassets.androidplatform.net/assets/../secret"))
        assertFalse(WebSecurityUtils.isAppAssetUrl("https://appassets.androidplatform.net/assets/%2e%2e/secret"))
        assertFalse(WebSecurityUtils.isAppAssetUrl("https://appassets.androidplatform.net/assets/%2E%2E/secret"))
        assertFalse(WebSecurityUtils.isAppAssetUrl("https://appassets.androidplatform.net/assets/foo%5cbar"))
        assertFalse(WebSecurityUtils.isAppAssetUrl("https://appassets.androidplatform.net/assets/foo%5Cbar"))
        assertFalse(WebSecurityUtils.isAppAssetUrl("https://user:pass@appassets.androidplatform.net/assets/www/index.html"))
        assertFalse(WebSecurityUtils.isAppAssetUrl("https://appassets.androidplatform.net:8080/assets/www/index.html"))
        assertFalse(WebSecurityUtils.isAppAssetUrl("https://google.com/search"))
        assertFalse(WebSecurityUtils.isAppAssetUrl("http://localhost:8080/"))
        assertFalse(WebSecurityUtils.isAppAssetUrl("javascript:alert(1)"))
        assertFalse(WebSecurityUtils.isAppAssetUrl("not a valid url"))
    }
}
