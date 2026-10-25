package com.thirteenth.codedating

import org.json.JSONObject
import org.json.JSONArray
import java.net.HttpURLConnection
import java.net.URL
import java.net.SocketTimeoutException
import java.io.ByteArrayOutputStream

data class Hypothesis(val hypothesis: String, val evidence: String, val alternative: String)
data class Observation(val quote: String, val observation: String)
data class Misstep(val quote: String, val possibleIssue: String, val repair: String)
data class MediaNote(val kind: String, val observation: String, val uncertainty: String)
data class RelationshipProgress(val stage: RelationshipStage, val evidence: String, val uncertainty: String, val alternative: String, val nextStep: String)
data class ConversationAnalysis(
    val summary: String, val observations: List<Observation>, val tone: List<Hypothesis>, val interest: List<Hypothesis>,
    val style: String, val humor: String, val flirt: String, val questions: List<String>, val missing: List<String>,
    val missteps: List<Misstep>, val nextStep: String, val nextReason: String, val media: List<MediaNote>, val progress: RelationshipProgress? = null
) {
    companion object {
        fun parse(response: JSONObject): ConversationAnalysis {
            require(response.getInt("schema_version") == 1)
            val source = response.getJSONObject("analysis")
            fun array(key: String) = source.getJSONArray(key).also { require(it.length() <= 100) }
            fun strings(key: String) = array(key).let { data -> (0 until data.length()).map { data.getString(it) } }
            fun hypotheses(key: String) = array(key).let { data -> (0 until data.length()).map {
                data.getJSONObject(it).run { Hypothesis(getString("hypothesis"), getString("evidence"), getString("alternative")) }
            } }
            val observations = array("observations").let { data -> (0 until data.length()).map {
                data.getJSONObject(it).run { Observation(getString("quote"), getString("observation")) }
            } }
            val missteps = array("possible_missteps").let { data -> (0 until data.length()).map {
                data.getJSONObject(it).run { Misstep(getString("quote"), getString("possible_issue"), getString("repair")) }
            } }
            val media = array("media_notes").let { data -> (0 until data.length()).map {
                data.getJSONObject(it).run { MediaNote(getString("kind"), getString("observation"), getString("uncertainty")) }
            } }
            val progress = source.optJSONObject("relationship_progress")?.let {
                RelationshipProgress(RelationshipStage.entries.single { stage -> stage.wire == it.getString("suggested_stage") },
                    it.getString("evidence"), it.getString("uncertainty"), it.getString("alternative"), it.getString("next_step"))
            }
            return ConversationAnalysis(source.getString("context_summary"), observations, hypotheses("emotional_tone_hypotheses"), hypotheses("interest_hypotheses"),
                source.getString("communication_style"), source.getString("humor_advice"), source.getString("flirt_advice"), strings("unanswered_questions"), strings("missing_context"),
                missteps, source.getString("next_step"), source.getString("next_step_reason"), media, progress)
        }
    }
}

class BackendFailure(val userMessage: String) : Exception(userMessage)

class IntelligenceClient {
    fun status(config: BackendConfig): Boolean {
        val response = request(config, "/v1/status", null)
        require(response.getInt("schema_version") == 1)
        return response.getBoolean("provider_configured")
    }
    fun analyze(config: BackendConfig, conversation: String, name: String, image: ImageAttachment?, dossier: Dossier? = null): ConversationAnalysis {
        config.validate()
        require(conversation.isNotBlank() && conversation.length <= 25000)
        val images = JSONArray().also { if (image != null) it.put(image.json()) }
        val payload = JSONObject().put("schema_version", 1).put("consent_to_cloud", true)
            .put("conversation", conversation).put("contact_name", name.take(120)).put("images", images)
            .put("contact_profile", dossier?.profileJson() ?: JSONObject.NULL)
        return try { ConversationAnalysis.parse(request(config, "/v1/analyze", payload)) }
        catch (error: BackendFailure) { throw error }
        catch (_: Exception) { throw BackendFailure("Сервер вернул неподходящий формат анализа. Контекст сохранён; проверь версию сервера.") }
    }

    fun transcribe(config: BackendConfig, audio: AudioAttachment): String {
        val payload = JSONObject().put("schema_version", 1).put("consent_to_cloud", true).put("format", audio.format).put("data_base64", audio.base64)
        val response = request(config, "/v1/transcribe", payload)
        require(response.getInt("schema_version") == 1)
        return response.getString("text").also { require(it.isNotBlank() && it.length <= 25000) }
    }

    internal fun request(config: BackendConfig, path: String, payload: JSONObject?): JSONObject {
        val validated = config.validate()
        val connection = URL(validated.url + path).openConnection() as HttpURLConnection
        try {
            connection.requestMethod = if (payload == null) "GET" else "POST"; connection.connectTimeout = 15000; connection.readTimeout = 90000
            connection.instanceFollowRedirects = false; connection.doOutput = payload != null
            connection.setRequestProperty("Authorization", "Bearer ${validated.token}")
            connection.setRequestProperty("Content-Type", "application/json; charset=utf-8")
            if (payload != null) {
                val body = payload.toString().toByteArray(Charsets.UTF_8)
                connection.setFixedLengthStreamingMode(body.size)
                connection.outputStream.use { it.write(body) }
            }
            val status = connection.responseCode
            val input = if (status in 200..299) connection.inputStream else connection.errorStream
            val bytes = input?.use { stream ->
                val output = ByteArrayOutputStream()
                val buffer = ByteArray(8192)
                while (output.size() <= 800000) {
                    val count = stream.read(buffer, 0, minOf(buffer.size, 800001 - output.size()))
                    if (count < 0) break
                    output.write(buffer, 0, count)
                }
                output.toByteArray()
            } ?: byteArrayOf()
            if (bytes.size > 800000) throw BackendFailure("Ответ сервера слишком большой. Повтори с меньшим контекстом.")
            val response = runCatching { JSONObject(String(bytes, Charsets.UTF_8)) }.getOrNull()
            if (status !in 200..299) {
                val code = response?.optJSONObject("error")?.optString("code")
                throw BackendFailure(when {
                    status == 401 -> "Сервер отклонил токен 13TH. Проверь подключение."
                    code == "provider_not_configured" && status == 503 -> "На сервере ещё не настроен ключ ИИ. Контекст сохранён."
                    code == "provider_auth_failed" && status == 503 -> "Провайдер отклонил доступ. Проверь ключ и права на сервере; ключ OpenAI в приложение вводить не нужно."
                    code == "provider_model_unavailable" && status == 503 -> "Настроенная модель недоступна. Проверь имя модели и доступ к ней на сервере."
                    code == "analysis_refused" && status == 422 -> "Модель не смогла выполнить этот запрос. Уточни контекст и попробуй снова."
                    status == 429 || code == "provider_rate_limited" -> "Достигнут лимит запросов. Подожди и повтори вручную."
                    status == 413 -> "Вложение слишком большое. Выбери файл поменьше."
                    status == 504 -> "ИИ не ответил вовремя. Контекст сохранён; можно повторить."
                    status == 422 -> "Проверь текст и формат вложения. Сервер не принял запрос."
                    status in 300..399 -> "Сервер перенаправляет запрос. Укажи конечный HTTPS адрес."
                    else -> "Сервер ИИ временно недоступен. Контекст сохранён; можно повторить."
                })
            }
            return response ?: throw BackendFailure("Ответ сервера не удалось прочитать.")
        } catch (error: BackendFailure) { throw error }
        catch (_: SocketTimeoutException) { throw BackendFailure("Соединение прервано по времени. Контекст сохранён.") }
        catch (_: Exception) { throw BackendFailure("Не удалось соединиться с сервером по HTTPS. Проверь интернет и адрес.") }
        finally { connection.disconnect() }
    }
}
