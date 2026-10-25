package com.thirteenth.codedating

import android.graphics.BitmapFactory
import android.util.Base64
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.foundation.Image
import androidx.compose.foundation.layout.*
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.platform.LocalFocusManager
import androidx.compose.ui.platform.LocalSoftwareKeyboardController
import androidx.compose.ui.graphics.asImageBitmap
import androidx.compose.ui.text.input.PasswordVisualTransformation
import androidx.compose.ui.unit.dp

@Composable
fun IntelligenceContent(activity: MainActivity, context: String, onContextChange: (String) -> Unit, character: CharacterSettings, dossier: Dossier?) {
    val store = remember { BackendConfigStore(activity.applicationContext) }
    var config by remember { mutableStateOf(store.load()) }
    var showConnection by remember { mutableStateOf(false) }
    var showMedia by remember { mutableStateOf(false) }
    var url by remember { mutableStateOf(config.url) }
    var token by remember { mutableStateOf(config.token) }
    var configError by remember { mutableStateOf<String?>(null) }
    var consent by remember { mutableStateOf(false) }
    var transcriptSpeaker by remember { mutableStateOf(Speaker.UNKNOWN) }
    val focus = LocalFocusManager.current
    val keyboard = LocalSoftwareKeyboardController.current
    val images = rememberLauncherForActivityResult(ActivityResultContracts.GetContent()) { uri -> if (uri != null) IntelligenceSession.loadImage(activity.applicationContext, uri) }
    val audio = rememberLauncherForActivityResult(ActivityResultContracts.OpenDocument()) { uri -> if (uri != null) IntelligenceSession.loadAudio(activity.applicationContext, uri) }
    val busy = IntelligenceSession.busy
    val configured = runCatching { config.validate() }.isSuccess

    AppCard(Modifier.fillMaxWidth()) {
        Column(Modifier.padding(16.dp), verticalArrangement = Arrangement.spacedBy(10.dp)) {
            Text("АНАЛИЗ ДИАЛОГА", style = MaterialTheme.typography.titleMedium)
            Text("ИИ отделяет наблюдения от предположений. Эмоции и намерения человека нельзя установить достоверно по переписке.", style = MaterialTheme.typography.bodySmall)
            AppOutlinedButton(enabled = !busy, onClick = { showConnection = !showConnection }, modifier = Modifier.fillMaxWidth()) { Text("ПОДКЛЮЧЕНИЕ ИИ") }
            if (showConnection) {
                Text("Укажи свой сервер 13TH и отдельный токен доступа. Ключ OpenAI вводится только на сервере.", style = MaterialTheme.typography.bodySmall)
                OutlinedTextField(colors = appFieldColors(), value = url, onValueChange = { url = it }, enabled = !busy, label = { Text("HTTPS адрес сервера") }, modifier = Modifier.fillMaxWidth(), singleLine = true)
                OutlinedTextField(colors = appFieldColors(), value = token, onValueChange = { token = it }, enabled = !busy, label = { Text("Токен 13TH — не ключ OpenAI") }, visualTransformation = PasswordVisualTransformation(), modifier = Modifier.fillMaxWidth(), singleLine = true)
                configError?.let { Text(it, color = MaterialTheme.colorScheme.error) }
                Button(enabled = !busy, onClick = {
                    configError = null
                    runCatching { BackendConfig(url, token).validate().also(store::save) }.fold(onSuccess = { config = it }, onFailure = { configError = it.message ?: "Не удалось сохранить подключение." })
                }) { Text("Сохранить подключение") }
                AppOutlinedButton(enabled = !busy, onClick = {
                    runCatching { config.validate() }.fold(onSuccess = { IntelligenceSession.check(it) }, onFailure = { configError = it.message })
                }) { Text("Проверить сервер") }
                AppTextButton(enabled = !busy, onClick = { store.clear(); config = BackendConfig(); url = ""; token = ""; consent = false }) { Text("Удалить подключение") }
            }
            Text(if (!configured) "Подключение ИИ требует настройки: укажи адрес и токен в «Подключение ИИ»." else "Сервер: ${config.url}", style = MaterialTheme.typography.bodySmall)
            AppTextButton(enabled = !busy, onClick = { showMedia = !showMedia }) { Text(if (showMedia) "Скрыть фото и голос" else "Фото, стикер или голос") }
            if (showMedia || IntelligenceSession.image != null || IntelligenceSession.audio != null) {
            AppOutlinedButton(enabled = !busy, onClick = { images.launch("image/*") }, modifier = Modifier.fillMaxWidth()) { Text("ДОБАВИТЬ ФОТО ИЛИ СТИКЕР") }
            IntelligenceSession.image?.let { selected ->
                val preview = remember(selected.base64) {
                    val bytes = Base64.decode(selected.base64, Base64.NO_WRAP)
                    BitmapFactory.decodeByteArray(bytes, 0, bytes.size, BitmapFactory.Options().apply { inSampleSize = 4 })
                }
                if (preview != null) Image(bitmap = preview.asImageBitmap(), contentDescription = "Выбранное изображение для ИИ", modifier = Modifier.fillMaxWidth().heightIn(max = 180.dp))
                Text("Будет передан один кадр. Анимация и звук стикера не анализируются.", style = MaterialTheme.typography.bodySmall)
                Row {
                    Checkbox(checked = selected.kind == "sticker_frame", enabled = !busy, onCheckedChange = { IntelligenceSession.image = selected.copy(kind = if (it) "sticker_frame" else "image") })
                    Text("Это кадр стикера")
                }
                AppTextButton(enabled = !busy, onClick = { IntelligenceSession.image = null }) { Text("Удалить изображение") }
            }
            AppOutlinedButton(enabled = !busy, onClick = { audio.launch(arrayOf("audio/*", "application/ogg")) }, modifier = Modifier.fillMaxWidth()) { Text("ДОБАВИТЬ ГОЛОСОВОЙ ФАЙЛ") }
            }
            Row {
                Checkbox(checked = consent, enabled = !busy, onCheckedChange = { consent = it })
                Text("Разрешаю передавать подтверждённый текст, выбранное досье и вложения моему серверу и OpenAI при нажатии кнопок ИИ.", style = MaterialTheme.typography.bodySmall)
            }
            Text("Снимок OCR остаётся на устройстве. Голос отправляется отдельной кнопкой; после отправки действуют правила хранения провайдера.", style = MaterialTheme.typography.bodySmall)
            IntelligenceSession.audio?.let { selected ->
                Text("Голосовой файл: ${selected.format.uppercase()} · до 8 МБ")
                Button(enabled = !busy && consent && configured, onClick = { IntelligenceSession.transcribe(config) }, modifier = Modifier.fillMaxWidth()) { Text("РАСШИФРОВАТЬ ГОЛОСОВОЕ") }
                AppTextButton(enabled = !busy, onClick = { IntelligenceSession.audio = null }) { Text("Удалить голосовой файл") }
            }
            if (IntelligenceSession.transcript.isNotEmpty()) {
                Text("Расшифровка может ошибаться. Проверь текст и автора; интонация по тексту не устанавливается.", style = MaterialTheme.typography.bodySmall)
                OutlinedTextField(colors = appFieldColors(), value = IntelligenceSession.transcript, enabled = !busy, onValueChange = { IntelligenceSession.transcript = it }, label = { Text("Исправить расшифровку") }, modifier = Modifier.fillMaxWidth())
                AppTextButton(enabled = !busy, onClick = { transcriptSpeaker = Speaker.entries[(transcriptSpeaker.ordinal + 1) % Speaker.entries.size] }) { Text("Автор: ${transcriptSpeaker.label}") }
                AppOutlinedButton(enabled = !busy, onClick = {
                    onContextChange(listOf(context.trim(), "${transcriptSpeaker.label} (расшифровка): ${IntelligenceSession.transcript.trim()}").filter { it.isNotBlank() }.joinToString("\n"))
                }, modifier = Modifier.fillMaxWidth()) { Text("ДОБАВИТЬ РАСШИФРОВКУ В КОНТЕКСТ") }
            }
            AppOutlinedButton(enabled = !busy && consent && context.isNotBlank() && context.length <= 25000 && configured, onClick = {
                focus.clearFocus(); keyboard?.hide()
                IntelligenceSession.analyze(config, context, dossier?.name ?: ScreenInput.draft.name, dossier)
            }, modifier = Modifier.fillMaxWidth()) { Text("АНАЛИЗИРОВАТЬ ДИАЛОГ") }
            if (context.length > 25000) Text("Для одного анализа оставь до 25 000 символов контекста.", color = MaterialTheme.colorScheme.error)
            if (busy) { LinearProgressIndicator(Modifier.fillMaxWidth()); Text("Обрабатываю запрос…", style = MaterialTheme.typography.bodySmall) }
            IntelligenceSession.error?.let { Text(it, color = MaterialTheme.colorScheme.error) }
            IntelligenceSession.status?.let { Text(it, style = MaterialTheme.typography.bodySmall) }
            AppTextButton(enabled = !busy, onClick = { IntelligenceSession.clear(); consent = false }) { Text("Очистить анализ и вложения") }
        }
    }
    ResponseContent(activity, config, context, dossier?.name ?: ScreenInput.draft.name, consent, character, dossier)
    IntelligenceSession.analysis?.let {
        Text(IntelligenceSession.analysisProfileLabel?.let { name -> "Анализ с досье: $name" } ?: "Анализ без досье")
        if (IntelligenceSession.analysisContext != context || IntelligenceSession.analysisProfile != dossier?.profileJson()?.toString())
            Text("Контекст или выбранное досье изменились после анализа. Для текущих данных запусти анализ снова.")
        AnalysisResult(it)
    }
}

@Composable
private fun AnalysisResult(analysis: ConversationAnalysis) {
    var expanded by remember(analysis) { mutableStateOf(true) }
    AppCard(Modifier.fillMaxWidth().testTag("analysis-card")) {
        Column(Modifier.padding(16.dp), verticalArrangement = Arrangement.spacedBy(12.dp)) {
            Text("РЕЗУЛЬТАТ АНАЛИЗА", style = MaterialTheme.typography.titleLarge)
            AppTextButton(onClick = { expanded = !expanded }) { Text(if (expanded) "Свернуть подробности" else "Показать подробности") }
            if (expanded) {
            Text("Для контекста на момент нажатия. ИИ может ошибаться; гипотезы не доказывают эмоции или намерения.", style = MaterialTheme.typography.bodySmall)
            Text("Контекст", style = MaterialTheme.typography.titleMedium); Text(analysis.summary)
            Text("Что заметила модель — сверь с диалогом", style = MaterialTheme.typography.titleMedium)
            analysis.observations.forEach { Text("«${it.quote}»\n${it.observation}") }
            Text("Тон: гипотезы", style = MaterialTheme.typography.titleMedium)
            analysis.tone.forEach { HypothesisContent(it) }
            Text("Заинтересованность: гипотезы", style = MaterialTheme.typography.titleMedium)
            analysis.interest.forEach { HypothesisContent(it) }
            Text("Стиль общения", style = MaterialTheme.typography.titleMedium); Text(analysis.style)
            Text("Юмор и флирт", style = MaterialTheme.typography.titleMedium); Text(analysis.humor); Text(analysis.flirt)
            Text("Неотвеченные вопросы", style = MaterialTheme.typography.titleMedium)
            if (analysis.questions.isEmpty()) Text("Модель не выделила неотвеченных вопросов.") else analysis.questions.forEach { Text("• $it") }
            Text("Чего не хватает", style = MaterialTheme.typography.titleMedium)
            analysis.missing.forEach { Text("• $it") }
            if (analysis.missteps.isNotEmpty()) {
                Text("Возможные ошибки", style = MaterialTheme.typography.titleMedium)
                analysis.missteps.forEach { Text("«${it.quote}»\n${it.possibleIssue}\nКак исправить: ${it.repair}") }
            }
            analysis.media.forEach { Text("Вложение / эмодзи\n${it.observation}\nНеопределённость: ${it.uncertainty}") }
            Text("Следующий шаг", style = MaterialTheme.typography.titleMedium); Text(analysis.nextStep); Text(analysis.nextReason)
            }
        }
    }
}

@Composable
private fun HypothesisContent(hypothesis: Hypothesis) {
    Text("Возможно: ${hypothesis.hypothesis}\nОснование: ${hypothesis.evidence}\nАльтернатива: ${hypothesis.alternative}")
}
