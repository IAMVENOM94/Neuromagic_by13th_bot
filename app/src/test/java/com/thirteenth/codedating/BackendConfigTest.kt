package com.thirteenth.codedating

import org.junit.Assert.*
import org.junit.Test

class BackendConfigTest {
    private val token = "private-test-token-" + "x".repeat(32)
    @Test fun validOriginIsNormalizedWithoutRevealingToken() {
        val config = BackendConfig(" https://example.test/ ", token).validate(false)
        assertEquals("https://example.test", config.url)
        assertFalse(config.toString().contains(token))
    }
    @Test fun releaseRejectsCleartextCredentialsAndAmbiguousUrls() {
        listOf("http://example.test", "http://127.0.0.1:8000", "https://user:password@example.test", "https://example.test?key=secret", "https://example.test/v1", "https://example.test#secret", "https://example.test:99999", "https://api.openai.com").forEach { url ->
            assertTrue("Must reject $url", runCatching { BackendConfig(url, token).validate(false) }.isFailure)
        }
    }
    @Test fun debugCleartextIsLimitedToLoopbackAndEmulatorHost() {
        assertEquals("http://127.0.0.1:8000", BackendConfig("http://127.0.0.1:8000", token).validate(true).url)
        assertTrue(runCatching { BackendConfig("http://192.168.1.2:8000", token).validate(true) }.isFailure)
    }
    @Test fun providerKeyCannotBeUsedAsMobileClientToken() {
        assertTrue(runCatching { BackendConfig("https://example.test", "sk-" + "x".repeat(40)).validate(false) }.isFailure)
        assertTrue(runCatching { BackendConfig("https://example.test", "short").validate(false) }.isFailure)
        assertTrue(runCatching { BackendConfig("https://example.test", "я".repeat(40)).validate(false) }.isFailure)
    }
}
