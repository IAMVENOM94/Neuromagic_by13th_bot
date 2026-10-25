package com.thirteenth.codedating

import android.content.ClipData
import android.content.ClipboardManager
import android.content.Context
import android.os.Build
import android.os.PersistableBundle
import android.widget.Toast
import androidx.compose.foundation.layout.*
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.unit.dp

@Composable
fun ResponseContent(activity: MainActivity, config: BackendConfig, context: String, name: String, consent: Boolean, character: CharacterSettings, dossier: Dossier?) {
    var intensity by remember { mutableFloatStateOf(50f) }
    val busy = IntelligenceSession.busy
    val ready = !busy && consent && context.isNotBlank() && context.length <= 25000 && runCatching { config.validate() }.isSuccess
    Card(Modifier.fillMaxWidth()) {
        Column(Modifier.padding(16.dp), verticalArrangement = Arrangement.spacedBy(10.dp)) {
            Text("ТРИ ВАРИАНТА ОТВЕТА", style = MaterialTheme.typography.titleLarge)
            Text("Интенсивность: ${intensity.toInt()}%")
            CleanSlider(intensity, Modifier.testTag("reply-intensity")) { intensity = it }
            Text("0% — мягкая инициатива, 100% — более прямо и игриво. Уважение к границам сохраняется.", style = MaterialTheme.typography.bodySmall)
            Text("Характер: юмор ${character.humor} · флирт ${character.flirt} · смелость ${character.bold} · романтика ${character.romance}", style = MaterialTheme.typography.bodySmall)
            Button(enabled = ready, onClick = { IntelligenceSession.generate(config, context, name, intensity.toInt(), character, dossier) }, modifier = Modifier.fillMaxWidth()) { Text("СОЗДАТЬ ТРИ ОТВЕТА") }
            if (busy) { LinearProgressIndicator(Modifier.fillMaxWidth()); Text("Обрабатываю запрос…") }
            IntelligenceSession.error?.let { Text(it, color = MaterialTheme.colorScheme.error) }
            if (!consent) Text("Для генерации и переработки отметь согласие на передачу данных выше.", style = MaterialTheme.typography.bodySmall)
            Text("Черновики создаёт ИИ. Проверь факты и отредактируй текст; отправляешь только ты. Переработка и объяснение учитывают текущее поле контекста и выбранное изображение.", style = MaterialTheme.typography.bodySmall)
        }
    }
    IntelligenceSession.replies.forEach { reply ->
        Card(Modifier.fillMaxWidth()) {
            Column(Modifier.padding(16.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
                Text(reply.style.label, style = MaterialTheme.typography.titleMedium)
                Text(reply.profileLabel?.let { "Создано с досье: $it" } ?: "Создано без досье", style = MaterialTheme.typography.bodySmall)
                if (reply.context != context || reply.profileSnapshot != dossier?.profileJson()?.toString()) Text("Контекст или досье изменились после создания этого варианта. Можно создать новые ответы или переработать этот с текущими данными.", style = MaterialTheme.typography.bodySmall)
                OutlinedTextField(value = reply.text, onValueChange = { IntelligenceSession.editReply(reply.style, it) }, enabled = !busy,
                    label = { Text("Редактировать: ${reply.style.label}") }, modifier = Modifier.fillMaxWidth().testTag("reply-editor-${reply.style.wire}"))
                OutlinedButton(enabled = !busy && reply.text.isNotBlank(), onClick = {
                    val clip = ClipData.newPlainText("13TH", reply.text)
                    if (Build.VERSION.SDK_INT >= 33) clip.description.extras = PersistableBundle().apply { putBoolean("android.content.extra.IS_SENSITIVE", true) }
                    (activity.getSystemService(Context.CLIPBOARD_SERVICE) as ClipboardManager).setPrimaryClip(clip)
                    Toast.makeText(activity, "Ответ скопирован", Toast.LENGTH_SHORT).show()
                }, modifier = Modifier.testTag("reply-copy-${reply.style.wire}")) { Text("КОПИРОВАТЬ") }
                listOf("retry" to "Переработать", "bolder" to "Смелее", "gentler" to "Нежнее", "shorter" to "Короче", "humor" to "С юмором").chunked(2).forEach { row ->
                    Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                        row.forEach { (instruction, label) ->
                            OutlinedButton(enabled = ready && reply.text.isNotBlank(), onClick = {
                                IntelligenceSession.transform(config, context, name, intensity.toInt(), reply, instruction, character, dossier)
                            }, modifier = Modifier.weight(1f).testTag("reply-$instruction-${reply.style.wire}")) { Text(label) }
                        }
                    }
                }
                TextButton(enabled = ready && reply.text.isNotBlank(), onClick = {
                    IntelligenceSession.transform(config, context, name, intensity.toInt(), reply, null, character, dossier)
                }, modifier = Modifier.testTag("reply-explain-${reply.style.wire}")) { Text("Почему этот ответ?") }
                reply.explanation?.let { Text(it, modifier = Modifier.testTag("reply-explanation-${reply.style.wire}")) }
            }
        }
    }
}
