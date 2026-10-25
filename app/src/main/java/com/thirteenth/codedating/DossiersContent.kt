package com.thirteenth.codedating

import androidx.compose.foundation.layout.*
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.unit.dp
import androidx.compose.ui.text.style.TextOverflow

@Composable
fun DossiersContent(collection: DossierCollection, storageError: String?, onRetry: () -> Unit, onSave: (DossierCollection) -> Boolean) {
    Text("ДОСЬЕ", style = MaterialTheme.typography.headlineMedium)
    if (storageError != null) {
        AppCard(Modifier.fillMaxWidth()) { Column(Modifier.padding(16.dp)) {
            Text(storageError, color = MaterialTheme.colorScheme.error)
            Text("Исходные данные не удалены. Редактирование отключено до успешного чтения.")
            Button(onClick = onRetry) { Text("ПОВТОРИТЬ ЧТЕНИЕ") }
        } }
        return
    }
    var draft by remember { mutableStateOf<Dossier?>(null) }
    var deleting by remember { mutableStateOf<Dossier?>(null) }
    var editorError by remember { mutableStateOf<String?>(null) }
    Text("Зашифровано на устройстве. Для персонализации выбирай карточку явно; личные заметки в ИИ не отправляются.")
    Button(onClick = { draft = Dossier(collection.nextId(), ""); editorError = null }, modifier = Modifier.fillMaxWidth()) { Text("+ НОВОЕ ЗНАКОМСТВО") }
    if (collection.items.isEmpty()) Text("Карточек пока нет. Добавь имя и только нужные для общения сведения.")
    collection.items.forEach { item ->
        AppCard(Modifier.fillMaxWidth().testTag("dossier-${item.id}")) { Column(Modifier.padding(16.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
            Text(item.name, style = MaterialTheme.typography.titleLarge)
            Text(listOf(item.platform, item.stage.title).filter { it.isNotBlank() }.joinToString(" · "))
            if (item.interests.isNotBlank()) Text("Интересы: ${item.interests}", maxLines = 2, overflow = TextOverflow.Ellipsis)
            if (item.summary.isNotBlank()) Text("Сводка — проверь: ${item.summary}", maxLines = 3, overflow = TextOverflow.Ellipsis)
            if (item.recommendations.isNotBlank()) Text("Рекомендации — проверь: ${item.recommendations}", maxLines = 3, overflow = TextOverflow.Ellipsis)
            Text(if (collection.selectedId == item.id) "Выбрано для персонализации" else "Не выбрано для ИИ")
            AppOutlinedButton(onClick = { onSave(collection.copy(selectedId = if (collection.selectedId == item.id) null else item.id)) }, modifier = Modifier.testTag("dossier-select-${item.id}")) {
                Text(if (collection.selectedId == item.id) "Убрать выбор" else "Использовать для ответов")
            }
            Row {
                AppTextButton(onClick = { draft = item; editorError = null }, modifier = Modifier.testTag("dossier-edit-${item.id}")) { Text("Изменить") }
                AppTextButton(onClick = { deleting = item }, modifier = Modifier.testTag("dossier-delete-${item.id}")) { Text("Удалить") }
            }
        } }
    }
    draft?.let { item ->
        AlertDialog(onDismissRequest = { draft = null }, title = { Text("Карточка знакомства") },
            text = { Column(Modifier.heightIn(max = 420.dp).verticalScroll(rememberScrollState()), verticalArrangement = Arrangement.spacedBy(10.dp)) {
                fun update(value: Dossier) { draft = value; editorError = null }
                DossierField("Имя или псевдоним", "name", item.name, 120) { update(item.copy(name = it)) }
                DossierField("Площадка знакомства", "platform", item.platform, 120) { update(item.copy(platform = it)) }
                DossierField("Интересы", "interests", item.interests, 2000) { update(item.copy(interests = it)) }
                DossierField("Предпочтения и границы", "preferences", item.preferences, 2000) { update(item.copy(preferences = it)) }
                DossierField("Подтверждённые факты", "facts", item.facts, 4000) { update(item.copy(facts = it)) }
                DossierField("История общения", "history", item.history, 25000) { update(item.copy(history = it)) }
                DossierField("Краткая сводка — проверь", "summary", item.summary, 4000) { update(item.copy(summary = it)) }
                var stagesOpen by remember { mutableStateOf(false) }
                Box {
                    AppTextButton(onClick = { stagesOpen = true }) { Text("Этап: ${item.stage.title}") }
                    DropdownMenu(expanded = stagesOpen, onDismissRequest = { stagesOpen = false }) {
                        RelationshipStage.entries.forEach { stage -> DropdownMenuItem(text = { Text(stage.title) }, onClick = { update(item.copy(stage = stage)); stagesOpen = false }) }
                    }
                }
                DossierField("Рекомендации — проверь", "recommendations", item.recommendations, 4000) { update(item.copy(recommendations = it)) }
                DossierField("Личные заметки · только на устройстве", "notes", item.notes, 8000) { update(item.copy(notes = it)) }
                Text("Фото и исходные снимки не сохраняются. Не записывай сведения, которые не нужны для общения.", style = MaterialTheme.typography.bodySmall)
                editorError?.let { Text(it, color = MaterialTheme.colorScheme.error) }
            } },
            confirmButton = { AppTextButton(enabled = item.name.isNotBlank(), onClick = {
                val updated = item.copy(name = item.name.trim())
                val items = if (collection.items.any { it.id == item.id }) collection.items.map { if (it.id == item.id) updated else it } else collection.items + updated
                if (onSave(collection.copy(items = items))) draft = null else editorError = "Не удалось сохранить. Черновик оставлен открытым."
            }) { Text("Сохранить карточку") } },
            dismissButton = { AppTextButton(onClick = { draft = null }) { Text("Отмена") } })
    }
    deleting?.let { item -> AlertDialog(onDismissRequest = { deleting = null }, title = { Text("Удалить досье?") },
        text = { Text("Карточка «${item.name}» и её история будут удалены с устройства.") },
        confirmButton = { AppTextButton(onClick = {
            if (onSave(collection.copy(items = collection.items.filterNot { it.id == item.id }, selectedId = collection.selectedId.takeUnless { it == item.id }))) deleting = null
        }) { Text("Удалить карточку") } }, dismissButton = { AppTextButton(onClick = { deleting = null }) { Text("Отмена") } }) }
}

@Composable private fun DossierField(label: String, key: String, value: String, limit: Int, onChange: (String) -> Unit) {
    OutlinedTextField(colors = appFieldColors(), value = value, onValueChange = { if (it.length <= maxOf(limit, value.length)) onChange(it) }, label = { Text(label) },
        supportingText = { if (value.length > limit) Text("Старое длинное поле сохранено полностью. Можно сократить вручную.") },
        singleLine = key in listOf("name", "platform"), maxLines = if (key in listOf("name", "platform")) 1 else 6,
        modifier = Modifier.fillMaxWidth().testTag("dossier-field-$key"))
}
