package com.thirteenth.codedating

import androidx.test.ext.junit.runners.AndroidJUnit4
import androidx.test.platform.app.InstrumentationRegistry
import org.json.JSONObject
import org.junit.Assert.*
import org.junit.Test
import org.junit.runner.RunWith

@RunWith(AndroidJUnit4::class)
class RelationshipProgressTest {
    @Test fun optionalContractSupportsOlderServerAndRejectsUnsupportedStage() {
        val fixture = InstrumentationRegistry.getInstrumentation().context.assets.open("analysis-response.example.json").bufferedReader().use { it.readText() }
        val current = JSONObject(fixture)
        assertEquals(RelationshipStage.ACQUAINTANCE, ConversationAnalysis.parse(current).progress!!.stage)
        current.getJSONObject("analysis").remove("relationship_progress")
        assertNull(ConversationAnalysis.parse(current).progress)
        val invalid = JSONObject(fixture)
        invalid.getJSONObject("analysis").getJSONObject("relationship_progress").put("suggested_stage", "unsupported")
        IntelligenceClientTest.Server(200, invalid.toString()).use { server ->
            assertTrue(runCatching { IntelligenceClient().analyze(BackendConfig(server.origin, ReplyClientTest.TOKEN), "Привет", "", null) }.exceptionOrNull() is BackendFailure)
            server.received()
        }
    }
}
