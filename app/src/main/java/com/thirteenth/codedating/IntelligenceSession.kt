package com.thirteenth.codedating

import android.content.Context
import android.net.Uri
import android.os.Handler
import android.os.Looper
import androidx.compose.runtime.*
import java.util.concurrent.Executors

/** Explicit requests only; results and attachments stay in memory. */
object IntelligenceSession {
    var busy by mutableStateOf(false); private set
    var error by mutableStateOf<String?>(null); private set
    var status by mutableStateOf<String?>(null); private set
    var analysis by mutableStateOf<ConversationAnalysis?>(null); private set
    var analysisContext by mutableStateOf<String?>(null); private set
    var analysisDossierId by mutableStateOf<Long?>(null); private set
    var analysisProfile by mutableStateOf<String?>(null); private set
    var analysisProfileLabel by mutableStateOf<String?>(null); private set
    var image by mutableStateOf<ImageAttachment?>(null)
    var audio by mutableStateOf<AudioAttachment?>(null)
    var transcript by mutableStateOf("")
    var replies by mutableStateOf<List<ReplyDraft>>(emptyList()); private set
    private val worker = Executors.newSingleThreadExecutor()
    private val main = Handler(Looper.getMainLooper())
    private val client = IntelligenceClient()
    private val replyClient = ReplyClient(client)

    private fun <T> run(task: () -> T, complete: (T) -> Unit) {
        if (busy) return
        busy = true; error = null; status = null
        worker.execute {
            val result = runCatching(task)
            main.post {
                busy = false
                result.fold(onSuccess = complete, onFailure = {
                    error = when (it) {
                        is BackendFailure -> it.userMessage
                        is IllegalArgumentException -> it.message ?: "Проверь выбранные данные и подключение."
                        else -> "Не удалось обработать запрос. Контекст сохранён; можно повторить."
                    }
                })
            }
        }
    }
    fun loadImage(context: Context, uri: Uri) = run({ CloudAttachment.image(context, uri) }) { image = it }
    fun loadAudio(context: Context, uri: Uri) = run({ CloudAttachment.audio(context, uri) }) { audio = it; transcript = "" }
    fun check(config: BackendConfig) = run({ client.status(config) }) {
        status = if (it) "Сервер доступен, ключ ИИ указан. Доступ к модели проверяется анализом."
            else "Сервер доступен, но ключ ИИ пока не настроен."
    }
    fun analyze(config: BackendConfig, conversation: String, name: String, dossier: Dossier? = null) {
        if (busy) return
        val selected = image
        analysis = null
        run({ client.analyze(config, conversation, name, selected, dossier) }) {
            analysis = it; analysisContext = conversation; analysisDossierId = dossier?.id
            analysisProfile = dossier?.profileJson()?.toString(); analysisProfileLabel = dossier?.name
        }
    }
    fun transcribe(config: BackendConfig) {
        val selected = audio ?: return
        run({ client.transcribe(config, selected) }) { transcript = it }
    }
    fun generate(config: BackendConfig, context: String, name: String, intensity: Int, character: CharacterSettings, dossier: Dossier?) {
        val selectedImage = image
        run({ replyClient.generate(config, context, name, intensity, selectedImage, character, dossier) }) { replies = it }
    }
    fun editReply(style: ReplyStyle, text: String) {
        if (busy) return
        replies = replies.map { if (it.style == style) it.copy(text = text.take(2500), explanation = null) else it }
    }
    fun transform(config: BackendConfig, context: String, name: String, intensity: Int, selected: ReplyDraft, instruction: String?, character: CharacterSettings, dossier: Dossier?) {
        val selectedImage = image
        run({ replyClient.selected(config, context, name, intensity, selectedImage, selected, instruction, character, dossier) }) { result ->
            replies = replies.map { if (it.style != selected.style) it else {
                if (instruction == null) it.copy(explanation = result)
                else it.copy(text = result, context = context, explanation = null, profileSnapshot = dossier?.profileJson()?.toString(), profileLabel = dossier?.name)
            } }
        }
    }
    fun clear() {
        if (busy) return
        image = null; audio = null; transcript = ""; analysis = null; replies = emptyList(); error = null; status = null
        analysisContext = null; analysisDossierId = null; analysisProfile = null; analysisProfileLabel = null
    }
}
