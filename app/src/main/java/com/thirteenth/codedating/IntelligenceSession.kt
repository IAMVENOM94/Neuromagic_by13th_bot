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
    var image by mutableStateOf<ImageAttachment?>(null)
    var audio by mutableStateOf<AudioAttachment?>(null)
    var transcript by mutableStateOf("")
    private val worker = Executors.newSingleThreadExecutor()
    private val main = Handler(Looper.getMainLooper())
    private val client = IntelligenceClient()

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
    fun analyze(config: BackendConfig, conversation: String, name: String) {
        if (busy) return
        val selected = image
        analysis = null
        run({ client.analyze(config, conversation, name, selected) }) { analysis = it }
    }
    fun transcribe(config: BackendConfig) {
        val selected = audio ?: return
        run({ client.transcribe(config, selected) }) { transcript = it }
    }
    fun clear() {
        if (busy) return
        image = null; audio = null; transcript = ""; analysis = null; error = null; status = null
    }
}
