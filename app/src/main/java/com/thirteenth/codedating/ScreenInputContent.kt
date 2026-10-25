package com.thirteenth.codedating

import android.app.Activity
import android.content.Intent
import android.media.projection.MediaProjectionManager
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.foundation.layout.*
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Modifier
import androidx.compose.ui.unit.dp

@Composable
fun ScreenInputContent(activity: MainActivity, manualText: String, onConfirmed: (String) -> Unit) {
    val gallery = rememberLauncherForActivityResult(ActivityResultContracts.GetContent()) { uri ->
        if (uri != null) ScreenInput.gallery(activity.applicationContext, uri)
    }
    val capture = rememberLauncherForActivityResult(ActivityResultContracts.StartActivityForResult()) { result ->
        val data = result.data
        if (result.resultCode == Activity.RESULT_OK && data != null) {
            try {
                activity.startForegroundService(Intent(activity, ScreenCaptureService::class.java).apply {
                    putExtra("result", result.resultCode); putExtra("consent", data)
                })
                activity.moveTaskToBack(true)
            } catch (_: RuntimeException) { ScreenInput.error("Не удалось начать захват. Открой приложение и попробуй снова.") }
        } else ScreenInput.error("Захват не разрешён. Можно выбрать снимок или вставить текст.")
    }
    AppCard(Modifier.fillMaxWidth()) {
        Column(Modifier.padding(16.dp), verticalArrangement = Arrangement.spacedBy(10.dp)) {
            Text("SMART SCREEN", style = MaterialTheme.typography.titleMedium)
            Text("После согласия есть 3 секунды, чтобы открыть переписку. Один кадр распознаётся на устройстве и не сохраняется. Вернись через уведомление, ✦ или открой 13TH.", style = MaterialTheme.typography.bodySmall)
            Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(8.dp)) {
            Button(enabled = !ScreenInput.busy, onClick = {
                capture.launch(activity.getSystemService(MediaProjectionManager::class.java).createScreenCaptureIntent())
            }, modifier = Modifier.weight(1f)) { Text("ЗАХВАТИТЬ ЭКРАН") }
            AppOutlinedButton(enabled = !ScreenInput.busy, onClick = { gallery.launch("image/*") }, modifier = Modifier.weight(1f)) { Text("СКРИНШОТ ИЗ ГАЛЕРЕИ") }
            }
            ScreenInput.status?.let { Text(it, style = MaterialTheme.typography.bodySmall) }
            if (ScreenInput.busy) {
                LinearProgressIndicator(Modifier.fillMaxWidth())
                AppTextButton(onClick = {
                    ScreenInput.cancel(); activity.stopService(Intent(activity, ScreenCaptureService::class.java))
                }) { Text("Отменить обработку") }
            }
            AppTextButton(enabled = manualText.isNotBlank() && !ScreenInput.busy, onClick = {
                ScreenInput.draft = DraftParser.manual(manualText)
            }, modifier = Modifier.fillMaxWidth()) { Text("РАЗОБРАТЬ ВСТАВЛЕННЫЙ ТЕКСТ") }
            Text("Для авторов используй «Я:» и «Она:» на отдельных строках. Без префикса автор неизвестен.", style = MaterialTheme.typography.bodySmall)
        }
    }
    val draft = ScreenInput.draft
    if (draft.messages.isNotEmpty()) {
        Text("ПРОВЕРКА ДИАЛОГА", style = MaterialTheme.typography.titleMedium)
        OutlinedTextField(colors = appFieldColors(), value = draft.name, onValueChange = { ScreenInput.draft = draft.copy(name = it) }, label = { Text("Имя — проверь предположение") }, modifier = Modifier.fillMaxWidth())
        Text("Автор по расположению — предположение. Нажми на автора, чтобы изменить; стрелки меняют порядок. Каждая строка OCR редактируется отдельно.", style = MaterialTheme.typography.bodySmall)
        draft.messages.forEachIndexed { index, message ->
            AppCard(Modifier.fillMaxWidth()) {
                Column(Modifier.padding(12.dp)) {
                    Row(horizontalArrangement = Arrangement.spacedBy(4.dp)) {
                        AppTextButton(onClick = {
                            ScreenInput.draft = draft.copy(messages = draft.messages.mapIndexed { i, item ->
                                if (i == index) item.copy(speaker = Speaker.entries[(item.speaker.ordinal + 1) % Speaker.entries.size]) else item
                            })
                        }, modifier = Modifier.weight(1f)) { Text("${index + 1}. ${message.speaker.label}") }
                        message.confidence?.let { Text("OCR $it%", style = MaterialTheme.typography.labelSmall) }
                    }
                    OutlinedTextField(colors = appFieldColors(), value = message.text, onValueChange = { text ->
                        ScreenInput.draft = draft.copy(messages = draft.messages.mapIndexed { i, item -> if (i == index) item.copy(text = text) else item })
                    }, modifier = Modifier.fillMaxWidth(), maxLines = 6, label = { Text("Сообщение ${index + 1}") })
                    Row {
                        fun move(delta: Int) {
                            val items = draft.messages.toMutableList()
                            val item = items.removeAt(index); items.add(index + delta, item)
                            ScreenInput.draft = draft.copy(messages = items)
                        }
                        AppTextButton(enabled = index > 0, onClick = { move(-1) }, modifier = Modifier.weight(1f)) { Text("↑ Выше") }
                        AppTextButton(enabled = index < draft.messages.lastIndex, onClick = { move(1) }, modifier = Modifier.weight(1f)) { Text("↓ Ниже") }
                    }
                    Row(Modifier.fillMaxWidth()) {
                        AppTextButton(onClick = { ScreenInput.draft = draft.copy(messages = draft.messages.filterIndexed { i, _ -> i != index }) }, modifier = Modifier.weight(1f)) { Text("Удалить") }
                        AppTextButton(onClick = { ScreenInput.draft = draft.copy(name = message.text) }, modifier = Modifier.weight(1f)) { Text("Это имя") }
                    }
                }
            }
        }
        Button(onClick = { onConfirmed(draft.asText()) }, modifier = Modifier.fillMaxWidth()) { Text("ПРИМЕНИТЬ ИСПРАВЛЕННЫЙ ДИАЛОГ") }
        AppTextButton(onClick = { ScreenInput.clear() }) { Text("Удалить распознанный черновик") }
    }
}
