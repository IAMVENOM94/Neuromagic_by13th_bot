package com.thirteenth.codedating

import androidx.compose.foundation.layout.*
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Modifier
import androidx.compose.ui.unit.dp

@Composable
fun SelectedDossierContent(dossier: Dossier?, context: String, onDossiers: () -> Unit, onClear: () -> Unit, onUpdate: (Dossier) -> Boolean) {
    var message by remember(dossier?.id) { mutableStateOf<String?>(null) }
    AppCard(Modifier.fillMaxWidth()) { Column(Modifier.padding(16.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
        Text(if (dossier == null) "Досье не выбрано" else "Досье: ${dossier.name}", style = MaterialTheme.typography.titleMedium)
        Text(if (dossier == null) "ИИ использует только текущий контекст и выбранные вложения." else
            "При согласии в ИИ также передаются поля этой карточки и сохранённая история. Личные заметки остаются на устройстве. Проверь, что диалог относится к этой карточке.", style = MaterialTheme.typography.bodySmall)
        AppOutlinedButton(onClick = onDossiers) { Text("ВЫБРАТЬ ДОСЬЕ") }
        dossier?.let { selected ->
            AppTextButton(onClick = onClear) { Text("УБРАТЬ ВЫБОР ДОСЬЕ") }
            AppOutlinedButton(enabled = context.isNotBlank(), onClick = {
                val history = listOf(selected.history.trim(), context.trim()).filter { it.isNotEmpty() }.joinToString("\n\n")
                message = when {
                    selected.history.trim() == context.trim() || selected.history.trim().endsWith("\n\n" + context.trim()) -> "Этот контекст уже есть в конце истории."
                    history.length > 25000 -> "История превысит 25 000 символов. Сначала сократи её в карточке; исходная история сохранена."
                    onUpdate(selected.copy(history = history)) -> "Контекст добавлен в зашифрованную историю."
                    else -> "Не удалось сохранить историю. Текущий контекст не изменён."
                }
            }) { Text("ЗАПИСАТЬ КОНТЕКСТ В ДОСЬЕ") }
            val analysis = IntelligenceSession.analysis
            val sameSource = IntelligenceSession.analysisContext == context && IntelligenceSession.analysisDossierId == selected.id &&
                IntelligenceSession.analysisProfile == selected.profileJson().toString()
            AppOutlinedButton(enabled = analysis != null && sameSource && !IntelligenceSession.busy, onClick = {
                if (analysis != null) message = if (onUpdate(selected.copy(summary = analysis.summary.take(4000),
                    recommendations = (analysis.nextStep + "\n" + analysis.nextReason).take(4000)))) "Сводка и рекомендация сохранены. Проверь их в карточке."
                    else "Не удалось сохранить анализ. Результат остался на экране."
            }) { Text("СОХРАНИТЬ АНАЛИЗ В ДОСЬЕ") }
            Text("Сводка ИИ и рекомендации могут ошибаться. История и анализ сохраняются только этими кнопками; факты и личные заметки не меняются.", style = MaterialTheme.typography.bodySmall)
        }
        message?.let { Text(it) }
    } }
}
