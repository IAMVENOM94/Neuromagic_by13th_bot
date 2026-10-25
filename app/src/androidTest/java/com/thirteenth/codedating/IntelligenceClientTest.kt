package com.thirteenth.codedating

import androidx.test.ext.junit.runners.AndroidJUnit4
import androidx.test.platform.app.InstrumentationRegistry
import org.json.JSONObject
import org.junit.Assert.*
import org.junit.Test
import org.junit.runner.RunWith
import java.io.Closeable
import java.net.InetAddress
import java.net.ServerSocket
import java.util.concurrent.Executors
import java.util.concurrent.TimeUnit
import java.util.concurrent.LinkedBlockingQueue

/** Real device HTTP stack against a loopback-only test server, never a live model. */
@RunWith(AndroidJUnit4::class)
class IntelligenceClientTest {
    private val token = "private-test-client-token-" + "x".repeat(32)
    private val context = InstrumentationRegistry.getInstrumentation().targetContext
    private val fixture get() = InstrumentationRegistry.getInstrumentation().context.assets.open("analysis-response.example.json").bufferedReader().use { it.readText() }

    class Server(private val status: Int, private val body: String, maxRequests: Int = 1, private val delayMillis: Long = 0,
        private val responseProvider: ((Int, Request) -> Pair<Int, String>)? = null) : Closeable {
        private val socket = ServerSocket(0, 1, InetAddress.getByName("127.0.0.1"))
        private val worker = Executors.newSingleThreadExecutor()
        val origin = "http://127.0.0.1:${socket.localPort}"
        @Volatile var requestCount = 0; private set
        data class Request(val line: String, val headers: Map<String, String>, val body: String)
        private val result = LinkedBlockingQueue<Request>()
        private val job = worker.submit {
            repeat(maxRequests) {
            socket.accept().use { connection ->
                requestCount++
                connection.soTimeout = 5000
                val input = connection.getInputStream().buffered()
                fun line(): String {
                    val output = StringBuilder()
                    while (true) {
                        val character = input.read()
                        if (character < 0 || character == 10) break
                        if (character != 13) output.append(character.toChar())
                        require(output.length < 20000)
                    }
                    return output.toString()
                }
                val requestLine = line()
                val headers = mutableMapOf<String, String>()
                while (true) {
                    val header = line(); if (header.isEmpty()) break
                    headers[header.substringBefore(':').lowercase()] = header.substringAfter(':').trim()
                }
                val bytes = ByteArray(headers["content-length"]?.toInt() ?: 0)
                var offset = 0
                while (offset < bytes.size) { val count = input.read(bytes, offset, bytes.size - offset); require(count > 0); offset += count }
                val request = Request(requestLine, headers, String(bytes, Charsets.UTF_8))
                val answer = responseProvider?.invoke(requestCount, request) ?: (status to body)
                if (delayMillis > 0) Thread.sleep(delayMillis)
                val response = answer.second.toByteArray(Charsets.UTF_8)
                connection.getOutputStream().use { out ->
                    out.write("HTTP/1.1 ${answer.first} Test\r\nContent-Type: application/json\r\nContent-Length: ${response.size}\r\nConnection: close\r\nLocation: https://redirect-target.invalid\r\n\r\n".toByteArray())
                    out.write(response); out.flush()
                }
                result.put(request)
            }
            }
        }
        fun received(): Request = result.poll(8, TimeUnit.SECONDS) ?: throw AssertionError("HTTP request not received")
        override fun close() { socket.close(); worker.shutdownNow() }
    }

    @Test fun actualHttpTransportUsesPrivateTokenExplicitConsentAndStructuredContract() {
        Server(200, fixture).use { server ->
            val result = IntelligenceClient().analyze(BackendConfig(server.origin, token), "Она: Как прошёл день? 🙂", "Мария", null)
            val request = server.received()
            assertTrue(request.line.startsWith("POST /v1/analyze "))
            assertEquals("Bearer $token", request.headers["authorization"])
            val json = JSONObject(request.body)
            assertTrue(json.getBoolean("consent_to_cloud"))
            assertEquals(1, json.getInt("schema_version"))
            assertTrue(json.getString("conversation").contains("Как прошёл день?"))
            assertTrue(result.interest.single().alternative.isNotBlank())
            assertEquals("Как прошёл день?", result.questions.single())
        }
    }

    @Test fun actualHttpErrorsAndRedirectsReturnActionableMessages() {
        listOf(401 to "токен", 429 to "лимит", 302 to "перенаправляет", 503 to "ключ ИИ").forEach { (status, expected) ->
            Server(status, "{\"error\":{\"code\":\"provider_not_configured\"}}").use { server ->
                val error = runCatching { IntelligenceClient().analyze(BackendConfig(server.origin, token), "Привет", "", null) }.exceptionOrNull()
                assertTrue(error is BackendFailure)
                assertTrue("Unexpected $status error: ${error?.message}", error!!.message!!.contains(expected, true))
                server.received()
            }
        }
    }

    @Test fun oversizedAndIncompatibleResponsesAreRejected() {
        listOf("x".repeat(800001), fixture.replace("\"schema_version\": 1", "\"schema_version\": 2")).forEach { body ->
            Server(200, body).use { server ->
                assertTrue(runCatching { IntelligenceClient().analyze(BackendConfig(server.origin, token), "Привет", "", null) }.exceptionOrNull() is BackendFailure)
                server.received()
            }
        }
    }

    @Test fun transcriptHttpContractPreservesRussianText() {
        Server(200, "{\"schema_version\":1,\"text\":\"Привет, Мария!\"}").use { server ->
            val text = IntelligenceClient().transcribe(BackendConfig(server.origin, token), AudioAttachment("test-audio-base64", "ogg"))
            assertEquals("Привет, Мария!", text)
            assertTrue(server.received().line.startsWith("POST /v1/transcribe "))
        }
    }

    @Test fun clientTokenUsesKeystoreAndCorruptionRequiresReconfiguration() {
        val name = "13th_backend_qa"
        val prefs = context.getSharedPreferences(name, 0)
        val store = BackendConfigStore(context, name)
        try {
            store.save(BackendConfig("https://example.test", token))
            assertEquals(token, BackendConfigStore(context, name).load().token)
            assertFalse(prefs.getString("token_cipher", "")!!.contains(token))
            assertFalse(prefs.all.values.any { it == token })
            prefs.edit().putString("token_cipher", "corrupted").commit()
            assertEquals("", store.load().token)
            assertEquals("https://example.test", store.load().url)
        } finally { store.clear() }
    }
}
