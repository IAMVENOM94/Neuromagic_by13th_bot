package com.thirteenth.codedating

import androidx.test.ext.junit.runners.AndroidJUnit4
import androidx.test.platform.app.InstrumentationRegistry
import org.json.JSONArray
import org.json.JSONObject
import org.junit.Assert.*
import org.junit.Test
import org.junit.runner.RunWith
import java.io.File

@RunWith(AndroidJUnit4::class)
class DossierRepositoryTest {
    private val context = InstrumentationRegistry.getInstrumentation().targetContext
    private val name = "13th_dossiers_qa"
    private val legacyName = "13th_legacy_qa"
    private val prefs get() = context.getSharedPreferences(legacyName, 0)
    private val file get() = File(context.noBackupFilesDir, "$name.encrypted")
    private fun cleanup() { PrivateTextStore(context, name).clear(); prefs.edit().clear().commit() }
    @Test fun legacyMigrationVerifiesEncryptionBeforeRemovalAndRetriesWithoutDuplicating() {
        cleanup()
        try {
            val originalNotes = "Старые личные заметки " + "я".repeat(9000)
            val legacy = JSONArray().put(JSONObject().put("id", 123L).put("name", "Мария").put("notes", originalNotes))
            prefs.edit().putString("dossiers", legacy.toString()).putInt("humor", 77).commit()
            val repository = DossierRepository(context, name, legacyName)
            val migrated = repository.load()
            assertEquals(123L, migrated.items.single().id); assertEquals(originalNotes, migrated.items.single().notes)
            assertFalse(prefs.contains("dossiers")); assertEquals(77, prefs.getInt("humor", 0))
            assertFalse(file.readText(Charsets.UTF_8).contains("Старые личные заметки"))
            val rich = migrated.items.single().copy(platform = "Площадка", interests = "Звёзды", preferences = "Без кофе",
                facts = "Любит какао", history = "Она: Привет", summary = "Знакомство", stage = RelationshipStage.ACQUAINTANCE, recommendations = "Уточнить планы")
            repository.save(DossierCollection(listOf(rich), rich.id))
            // Simulate interruption after the encrypted write but before deleting the source.
            prefs.edit().putString("dossiers", legacy.toString()).commit()
            assertEquals(DossierCollection(listOf(rich), rich.id), DossierRepository(context, name, legacyName).load())
            // A later legacy edit with the same ID must preserve both versions.
            legacy.getJSONObject(0).put("notes", "Изменено старой версией")
            prefs.edit().putString("dossiers", legacy.toString()).commit()
            val merged = repository.load()
            assertEquals(2, merged.items.size); assertEquals(rich, merged.items.first()); assertEquals(rich.id, merged.selectedId)
            assertTrue(merged.items.any { it.notes == "Изменено старой версией" })
            assertEquals(2, repository.load().items.size)
            repository.save(merged.copy(items = merged.items.filterNot { it.id == rich.id }, selectedId = null))
            assertEquals(1, repository.load().items.size)
        } finally { cleanup() }
    }
    @Test fun invalidLegacyAndTamperedEncryptedDataNeverBecomeAnEmptyOverwrite() {
        cleanup()
        try {
            val repository = DossierRepository(context, name, legacyName)
            prefs.edit().putString("dossiers", "invalid-private-source").commit()
            assertTrue(runCatching { repository.load() }.isFailure)
            assertEquals("invalid-private-source", prefs.getString("dossiers", null)); assertFalse(file.exists())
            prefs.edit().remove("dossiers").commit()
            repository.save(DossierCollection(listOf(Dossier(1, "Тест", "Личные заметки")), 1))
            val bytes = file.readBytes(); bytes[bytes.lastIndex] = (bytes.last().toInt() xor 1).toByte(); file.writeBytes(bytes)
            assertTrue(runCatching { repository.load() }.isFailure); assertArrayEquals(bytes, file.readBytes())
        } finally { cleanup() }
    }
    @Test fun profilePersonalizesActualHttpRequestsWithoutLeakingPrivateNotes() {
        val dossier = Dossier(42, "Мария", "PRIVATE_NOTE_NEVER_UPLOAD", interests = "Астрономия", preferences = "Любит какао", legacyOrigin = "private-migration-marker")
        IntelligenceClientTest.Server(200, ReplyClientTest.FIXTURE).use { server ->
            ReplyClient().generate(BackendConfig(server.origin, ReplyClientTest.TOKEN), "Она: Что предложишь?", dossier.name, 50, null, dossier = dossier)
            val request = server.received().body
            assertEquals("Астрономия", JSONObject(request).getJSONObject("contact_profile").getString("interests"))
            assertFalse(request.contains("PRIVATE_NOTE")); assertFalse(request.contains("legacy_origin")); assertFalse(request.contains("private-migration-marker"))
        }
        val fixture = InstrumentationRegistry.getInstrumentation().context.assets.open("analysis-response.example.json").bufferedReader().use { it.readText() }
        IntelligenceClientTest.Server(200, fixture).use { server ->
            IntelligenceClient().analyze(BackendConfig(server.origin, ReplyClientTest.TOKEN), "Привет", dossier.name, null, dossier)
            val request = server.received().body
            assertEquals("Любит какао", JSONObject(request).getJSONObject("contact_profile").getString("preferences"))
            assertFalse(request.contains("PRIVATE_NOTE")); assertFalse(JSONObject(request).getJSONObject("contact_profile").has("id"))
        }
    }
}
