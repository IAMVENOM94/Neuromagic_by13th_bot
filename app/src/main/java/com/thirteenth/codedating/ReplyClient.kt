package com.thirteenth.codedating

import org.json.JSONArray
import org.json.JSONObject

enum class ReplyStyle(val wire: String, val label: String) {
    NATURAL("natural", "Естественный"), CHARISMATIC("charismatic", "Харизматичный"), BOLD("bold", "Смелый")
}
data class ReplyDraft(val style: ReplyStyle, val text: String, val context: String, val explanation: String? = null,
    val profileSnapshot: String? = null, val profileLabel: String? = null) {
    override fun toString() = "ReplyDraft(style=$style, private content=<redacted>)"
}

class ReplyClient(private val http: IntelligenceClient = IntelligenceClient()) {
    private fun payload(context: String, name: String, intensity: Int, image: ImageAttachment?, character: CharacterSettings, dossier: Dossier?): JSONObject {
        require(context.isNotBlank() && context.length <= 25000 && intensity in 0..100)
        return JSONObject().put("schema_version", 1).put("consent_to_cloud", true).put("conversation", context)
            .put("contact_name", name.take(120)).put("intensity", intensity)
            .put("character", JSONObject().put("humor", character.humor).put("flirt", character.flirt).put("bold", character.bold).put("romance", character.romance))
            .put("contact_profile", dossier?.profileJson() ?: JSONObject.NULL)
            .put("images", JSONArray().also { if (image != null) it.put(image.json()) })
    }
    private fun text(value: String) = value.trim().also { require(it.isNotEmpty() && it.length <= 2500) }
    private fun <T> parsed(block: () -> T): T = try { block() }
        catch (error: BackendFailure) { throw error }
        catch (_: Exception) { throw BackendFailure("Неподходящий формат ответа. Черновики сохранены; проверь версию сервера.") }

    fun generate(config: BackendConfig, context: String, name: String, intensity: Int, image: ImageAttachment?, character: CharacterSettings = CharacterSettings(), dossier: Dossier? = null): List<ReplyDraft> {
        config.validate()
        val input = payload(context, name, intensity, image, character, dossier)
        return parsed {
            val body = http.request(config, "/v1/replies/generate", input)
            require(body.getInt("schema_version") == 1)
            val variants = body.getJSONObject("variants")
            ReplyStyle.entries.map { ReplyDraft(it, text(variants.getString(it.wire)), context, profileSnapshot = dossier?.profileJson()?.toString(), profileLabel = dossier?.name) }.also { drafts ->
                require(drafts.map { it.text.lowercase() }.distinct().size == 3)
            }
        }
    }
    fun selected(config: BackendConfig, context: String, name: String, intensity: Int, image: ImageAttachment?,
        selected: ReplyDraft, instruction: String? = null, character: CharacterSettings = CharacterSettings(), dossier: Dossier? = null): String {
        config.validate()
        val input = payload(context, name, intensity, image, character, dossier).put("selected_style", selected.style.wire).put("selected_text", text(selected.text))
        if (instruction != null) {
            require(instruction in listOf("retry", "bolder", "gentler", "shorter", "humor"))
            input.put("instruction", instruction)
        }
        return parsed {
            val body = http.request(config, if (instruction == null) "/v1/replies/explain" else "/v1/replies/rewrite", input)
            require(body.getInt("schema_version") == 1)
            text(body.getString(if (instruction == null) "explanation" else "text"))
        }
    }
}
