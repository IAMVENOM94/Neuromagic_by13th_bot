package com.thirteenth.codedating

import androidx.test.ext.junit.runners.AndroidJUnit4
import androidx.test.platform.app.InstrumentationRegistry
import org.json.JSONObject
import org.junit.Assert.*
import org.junit.Test
import org.junit.runner.RunWith
import java.io.File

@RunWith(AndroidJUnit4::class)
class ReplyClientTest {
    companion object {
        const val FIXTURE = """{"schema_version":1,"variants":{"natural":"Когда пойдёшь гулять?","charismatic":"Набережная зовёт, кофе уже готов 🙂","bold":"Давай прогуляемся вместе в субботу?"},"text":"Прогуляемся в субботу?","explanation":"Продолжает тему прогулки и оставляет выбор собеседнице."}"""
        val TOKEN = "private-reply-test-token-" + "x".repeat(32)
    }
    @Test fun generationAndSelectedEditedTextUseActualHttpContract() {
        IntelligenceClientTest.Server(200, FIXTURE, 3).use { server ->
            val config = BackendConfig(server.origin, TOKEN)
            val client = ReplyClient()
            val replies = client.generate(config, "Она: Хочу погулять", "Мария", 37, null)
            assertEquals(3, replies.map { it.text }.distinct().size)
            val generated = JSONObject(server.received().body)
            assertEquals(37, generated.getInt("intensity")); assertTrue(generated.getBoolean("consent_to_cloud"))
            val edited = replies.first().copy(text = "Мой отредактированный ответ")
            assertEquals("Прогуляемся в субботу?", client.selected(config, "Она: Хочу погулять", "Мария", 74, null, edited, "shorter"))
            val rewrite = server.received()
            assertTrue(rewrite.line.contains("/v1/replies/rewrite"))
            assertEquals(edited.text, JSONObject(rewrite.body).getString("selected_text"))
            assertEquals(74, JSONObject(rewrite.body).getInt("intensity"))
            assertTrue(client.selected(config, "Она: Хочу погулять", "Мария", 74, null, edited).contains("прогулки"))
            assertTrue(server.received().line.contains("/v1/replies/explain"))
        }
    }
    @Test fun duplicateVariantsAndRateLimitFailWithActionableError() {
        val duplicate = FIXTURE.replace("Набережная зовёт, кофе уже готов 🙂", "Когда пойдёшь гулять?")
        listOf(200 to duplicate, 429 to "{}").forEach { (status, fixture) ->
            IntelligenceClientTest.Server(status, fixture).use { server ->
                val failure = runCatching { ReplyClient().generate(BackendConfig(server.origin, TOKEN), "Привет", "", 50, null) }.exceptionOrNull()
                assertTrue(failure is BackendFailure)
                if (status == 429) assertTrue(failure!!.message!!.contains("лимит"))
                server.received()
            }
        }
    }
    @Test fun privateContextSurvivesNewStoreInstanceAndTamperingFailsClosed() {
        val context = InstrumentationRegistry.getInstrumentation().targetContext
        val name = "13th_context_qa"
        val store = PrivateTextStore(context, name)
        val file = File(context.noBackupFilesDir, "$name.encrypted")
        try {
            val text = "Личный контекст Марии: прогулка в субботу"
            store.save(text)
            assertEquals(text, PrivateTextStore(context, name).load())
            assertFalse(String(file.readBytes(), Charsets.UTF_8).contains(text))
            val bytes = file.readBytes(); bytes[bytes.lastIndex] = (bytes.last().toInt() xor 1).toByte(); file.writeBytes(bytes)
            assertTrue(runCatching { store.load() }.isFailure)
            assertArrayEquals(bytes, file.readBytes())
            store.clear(); assertEquals("", store.load())
        } finally { store.clear() }
    }
}
