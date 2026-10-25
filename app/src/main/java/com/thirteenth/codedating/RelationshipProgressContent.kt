package com.thirteenth.codedating

import androidx.compose.foundation.layout.*
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Modifier
import androidx.compose.ui.unit.dp

@Composable
fun RelationshipProgressContent(dossier: Dossier?, context: String, onDossiers: () -> Unit, onUpdate: (Dossier) -> Boolean) {
    val analysis = IntelligenceSession.analysis ?: return
    val progress = analysis.progress ?: return
    var confirmed by remember(analysis, dossier?.id) { mutableStateOf(false) }
    var error by remember(analysis, dossier?.id) { mutableStateOf<String?>(null) }
    val sameSource = IntelligenceSession.analysisContext == context && IntelligenceSession.analysisDossierId == dossier?.id &&
        IntelligenceSession.analysisProfile == dossier?.profileJson()?.toString()
    AppCard(Modifier.fillMaxWidth()) { Column(Modifier.padding(16.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
        Text("ЭТАП ЗНАКОМСТВА · ГИПОТЕЗА", style = MaterialTheme.typography.titleMedium)
        Text(progress.stage.title, style = MaterialTheme.typography.titleLarge)
        Text("Основание: ${progress.evidence}")
        Text("Неопределённость: ${progress.uncertainty}")
        Text("Альтернатива: ${progress.alternative}")
        Text("Следующий шаг: ${progress.nextStep}")
        Text("Это предложение модели. Этап не доказывает чувства или согласие и не меняется без твоего подтверждения.", style = MaterialTheme.typography.bodySmall)
        if (!sameSource && !confirmed) Text("Данные изменились после анализа. Для подтверждения нужен новый анализ текущего контекста и выбранного досье.")
        if (dossier == null) Text("Выбери досье, чтобы сохранить подтверждённый этап.")
        else Text("Сохранённый этап: ${dossier.stage.title}")
        Button(enabled = dossier != null && sameSource && !confirmed && progress.stage != RelationshipStage.UNKNOWN && !IntelligenceSession.busy, onClick = {
            if (dossier != null) {
                if (onUpdate(dossier.copy(stage = progress.stage))) { confirmed = true; error = null }
                else error = "Не удалось сохранить этап. Прежнее значение осталось в карточке."
            }
        }) { Text("ПОДТВЕРДИТЬ ЭТАП") }
        if (confirmed && dossier?.stage == progress.stage) Text("Этап подтверждён и сохранён.")
        if (progress.stage == RelationshipStage.UNKNOWN) Text("Недостаточно данных: уточни контекст или выбери этап вручную в карточке.")
        AppTextButton(onClick = onDossiers) { Text("ОТКРЫТЬ ДОСЬЕ ДЛЯ РУЧНОГО ВЫБОРА") }
        error?.let { Text(it, color = MaterialTheme.colorScheme.error) }
    } }
}
