package com.thirteenth.codedating

import android.content.Context
import org.json.JSONArray
import org.json.JSONObject
import java.security.MessageDigest

enum class RelationshipStage(val wire: String, val title: String) {
    UNKNOWN("unknown", "Не указан"), FIRST_MESSAGE("first_message", "Первое сообщение"),
    ACQUAINTANCE("acquaintance", "Знакомство"), INTEREST("interest", "Развитие интереса"), FLIRT("flirt", "Флирт"),
    PLANNING_MEETING("planning_meeting", "Подготовка к встрече"), AFTER_MEETING("after_meeting", "Общение после встречи"),
    RELATIONSHIP("relationship", "Развитие отношений")
}

data class Dossier(
    val id: Long, val name: String, val notes: String = "", val platform: String = "", val interests: String = "",
    val preferences: String = "", val facts: String = "", val history: String = "", val summary: String = "",
    val stage: RelationshipStage = RelationshipStage.UNKNOWN, val recommendations: String = "", val legacyOrigin: String = ""
) {
    override fun toString() = "Dossier(id=$id, private content=<redacted>)"
    fun json() = JSONObject().put("id", id).put("name", name).put("notes", notes).put("platform", platform)
        .put("interests", interests).put("preferences", preferences).put("facts", facts).put("history", history)
        .put("summary", summary).put("stage", stage.wire).put("recommendations", recommendations).put("legacy_origin", legacyOrigin)
    /** Private notes and migration metadata deliberately never leave the device. */
    fun profileJson() = JSONObject().put("name", name.take(120)).put("platform", platform.take(120))
        .put("interests", interests.take(2000)).put("preferences", preferences.take(2000)).put("facts", facts.take(4000))
        .put("history", history.takeLast(25000)).put("summary", summary.take(4000)).put("current_stage", stage.wire)
        .put("recommendations", recommendations.take(4000))
    companion object {
        fun parse(source: JSONObject) = Dossier(source.getLong("id"), source.getString("name"), source.optString("notes"),
            source.optString("platform"), source.optString("interests"), source.optString("preferences"), source.optString("facts"),
            source.optString("history"), source.optString("summary"), RelationshipStage.entries.single { it.wire == source.optString("stage", "unknown") },
            source.optString("recommendations"), source.optString("legacy_origin"))
    }
}

data class DossierCollection(val items: List<Dossier> = emptyList(), val selectedId: Long? = null) {
    val selected get() = items.firstOrNull { it.id == selectedId }
    fun nextId(): Long = maxOf(System.currentTimeMillis(), (items.maxOfOrNull { it.id } ?: 0) + 1)
    fun json(): String = JSONObject().put("schema_version", 2).put("selected_id", selectedId ?: JSONObject.NULL)
        .put("dossiers", JSONArray().also { array -> items.forEach { array.put(it.json()) } }).toString()
    fun validate(): DossierCollection = apply {
        require(items.map { it.id }.distinct().size == items.size && items.all { it.id in 0 until Long.MAX_VALUE && it.name.isNotBlank() })
        require(selectedId == null || selected != null)
    }
    companion object {
        fun parse(text: String): DossierCollection {
            val source = JSONObject(text); require(source.getInt("schema_version") == 2)
            val data = source.getJSONArray("dossiers")
            return DossierCollection((0 until data.length()).map { Dossier.parse(data.getJSONObject(it)) },
                if (source.isNull("selected_id")) null else source.getLong("selected_id")).validate()
        }
    }
}

class DossierRepository(context: Context, private val storageName: String = "13th_dossiers_v2", legacyName: String = "13th_private_v1") {
    private val encrypted = PrivateTextStore(context, storageName)
    private val legacy = context.getSharedPreferences(legacyName, Context.MODE_PRIVATE)
    fun save(collection: DossierCollection) {
        collection.validate()
        encrypted.save(collection.json())
        check(DossierCollection.parse(encrypted.load()) == collection)
    }
    fun load(): DossierCollection {
        val stored = encrypted.load()
        var collection = if (stored.isEmpty()) DossierCollection() else DossierCollection.parse(stored)
        val old = legacy.getString("dossiers", null) ?: return collection
        val array = JSONArray(old)
        val entries = (0 until array.length()).map { index ->
            val source = array.getJSONObject(index)
            val id = source.getLong("id"); val name = source.getString("name"); val notes = source.optString("notes")
            val fingerprint = MessageDigest.getInstance("SHA-256").digest(JSONArray().put(id).put(name).put(notes).toString().toByteArray(Charsets.UTF_8))
                .joinToString("") { "%02x".format(it) }
            Dossier(id, name, notes, legacyOrigin = fingerprint)
        }
        // Validate the complete source before writing or removing any legacy data.
        DossierCollection(entries).validate()
        entries.forEach { entry ->
            if (collection.items.none { it.legacyOrigin == entry.legacyOrigin }) {
                val preserved = if (collection.items.any { it.id == entry.id }) entry.copy(id = collection.nextId()) else entry
                collection = collection.copy(items = collection.items + preserved)
            }
        }
        save(collection) // Atomic encrypted write + decrypt/readback verification first.
        check(legacy.edit().remove("dossiers").commit()) // Other preferences remain intact.
        return collection
    }
}
