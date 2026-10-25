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
import androidx.compose.ui.platform.LocalFocusManager
import androidx.compose.ui.platform.LocalSoftwareKeyboardController
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp

@Composable
fun ResponseContent(activity: MainActivity, config: BackendConfig, context: String, name: String, consent: Boolean, character: CharacterSettings, dossier: Dossier?) {
    var intensity by remember { mutableFloatStateOf(50f) }
    var selectedStyle by remember { mutableStateOf<ReplyStyle?>(null) }
    val focus = LocalFocusManager.current
    val keyboard = LocalSoftwareKeyboardController.current
    fun finishEditing() { focus.clearFocus(); keyboard?.hide() }
    val busy = IntelligenceSession.busy
    val ready = !busy && consent && context.isNotBlank() && context.length <= 25000 && runCatching { config.validate() }.isSuccess
    AppCard(Modifier.fillMaxWidth().testTag("response-controls")) {
        Column(Modifier.padding(14.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
            Text("ТРИ ВАРИАНТА ОТВЕТА", style = MaterialTheme.typography.titleLarge)
            Text("Интенсивность: ${intensity.toInt()}%")
            CleanSlider(intensity, Modifier.testTag("reply-intensity")) { intensity = it }
            Text("От мягкой инициативы к более прямой и игривой. Границы собеседницы сохраняются.", style = MaterialTheme.typography.bodySmall)
            Text("Характер: юмор ${character.humor} · флирт ${character.flirt} · смелость ${character.bold} · романтика ${character.romance}", style = MaterialTheme.typography.bodySmall)
            Button(enabled = ready, onClick = { finishEditing(); IntelligenceSession.generate(config, context, name, intensity.toInt(), character, dossier) }, modifier = Modifier.fillMaxWidth().heightIn(min = 48.dp)) { Text("СОЗДАТЬ ТРИ ОТВЕТА") }
            if (busy) { LinearProgressIndicator(Modifier.fillMaxWidth()); Text("Обрабатываю запрос…") }
            IntelligenceSession.error?.let { Text(it, color = MaterialTheme.colorScheme.error) }
            if (!consent) Text("Отметь согласие выше, чтобы подключить ИИ.", style = MaterialTheme.typography.bodySmall)
            Text("Проверь факты перед копированием. Переработка учитывает текущие контекст, характер и вложение. Отправляешь только ты.", style = MaterialTheme.typography.bodySmall)
        }
    }
    IntelligenceSession.replies.forEach { reply ->
        val expanded = selectedStyle == reply.style
        AppCard(Modifier.fillMaxWidth().testTag("reply-card-${reply.style.wire}")) {
            Column(Modifier.padding(14.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
                Text(reply.style.label, style = MaterialTheme.typography.titleMedium)
                Text(reply.profileLabel?.let { "С досье: $it" } ?: "Без досье", style = MaterialTheme.typography.bodySmall, color = MaterialTheme.colorScheme.onSurfaceVariant)
                if (reply.context != context || reply.profileSnapshot != dossier?.profileJson()?.toString()) Text("Контекст или досье изменились. Создай новые ответы или переработай этот с текущими данными.", style = MaterialTheme.typography.bodySmall)
                if (expanded) OutlinedTextField(colors = appFieldColors(), value = reply.text, onValueChange = { IntelligenceSession.editReply(reply.style, it) }, enabled = !busy,
                    label = { Text("Редактировать: ${reply.style.label}") }, minLines = 2, maxLines = 6,
                    modifier = Modifier.fillMaxWidth().testTag("reply-editor-${reply.style.wire}"))
                else Text(reply.text, maxLines = 4, overflow = TextOverflow.Ellipsis)
                Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                    AppTextButton(enabled = !busy, onClick = { finishEditing(); selectedStyle = if (expanded) null else reply.style }, modifier = Modifier.weight(1f).testTag("reply-select-${reply.style.wire}")) { Text(if (expanded) "Свернуть" else "Редактировать") }
                    AppOutlinedButton(enabled = !busy && reply.text.isNotBlank(), onClick = { finishEditing(); copyReply(activity, reply.text) }, modifier = Modifier.weight(1f).testTag("reply-copy-${reply.style.wire}")) { Text("Копировать") }
                }
                if (expanded) {
                    listOf("retry" to "Переработать", "bolder" to "Смелее", "gentler" to "Нежнее", "shorter" to "Короче", "humor" to "С юмором").chunked(2).forEach { row ->
                        Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                            row.forEach { (instruction, label) ->
                                AppOutlinedButton(enabled = ready && reply.text.isNotBlank(), onClick = {
                                    finishEditing(); IntelligenceSession.transform(config, context, name, intensity.toInt(), reply, instruction, character, dossier)
                                }, modifier = Modifier.weight(1f).testTag("reply-$instruction-${reply.style.wire}")) { Text(label) }
                            }
                        }
                    }
                    AppTextButton(enabled = ready && reply.text.isNotBlank(), onClick = {
                        finishEditing(); IntelligenceSession.transform(config, context, name, intensity.toInt(), reply, null, character, dossier)
                    }, modifier = Modifier.testTag("reply-explain-${reply.style.wire}")) { Text("Почему этот ответ?") }
                    reply.explanation?.let { Text(it, modifier = Modifier.testTag("reply-explanation-${reply.style.wire}")) }
                }
            }
        }
    }
}

private fun copyReply(activity: MainActivity, text: String) {
    val clip = ClipData.newPlainText("13TH", text)
    if (Build.VERSION.SDK_INT >= 33) clip.description.extras = PersistableBundle().apply { putBoolean("android.content.extra.IS_SENSITIVE", true) }
    (activity.getSystemService(Context.CLIPBOARD_SERVICE) as ClipboardManager).setPrimaryClip(clip)
    if (Build.VERSION.SDK_INT < 33) Toast.makeText(activity, "Ответ скопирован", Toast.LENGTH_SHORT).show()
}
