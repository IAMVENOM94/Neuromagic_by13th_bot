package com.thirteenth.codedating

import android.content.Context
import android.content.Intent
import android.Manifest
import android.content.pm.PackageManager
import android.os.Build
import android.net.Uri
import android.provider.Settings
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.contract.ActivityResultContracts
import android.os.Bundle
import androidx.activity.ComponentActivity
import androidx.activity.compose.setContent
import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import org.json.JSONArray
import org.json.JSONObject

private val Void = Color(0xFF09090B)
private val Graphite = Color(0xFF1C1C22)
private val Crimson = Color(0xFFE52535)
private val Pale = Color(0xFFE8E8EA)
private val Muted = Color(0xFFB7B7C0)
private val Outline = Color(0xFF34343C)

private data class Dossier(val id: Long, val name: String, val notes: String)

private class LocalStore(context: Context) {
    private val prefs = context.getSharedPreferences("13th_private_v1", Context.MODE_PRIVATE)
    fun dossiers(): List<Dossier> = try {
        val array = JSONArray(prefs.getString("dossiers", "[]"))
        (0 until array.length()).map { index ->
            val o = array.getJSONObject(index)
            Dossier(o.getLong("id"), o.getString("name"), o.optString("notes"))
        }
    } catch (_: Exception) { emptyList() }
    fun saveDossiers(items: List<Dossier>) {
        val arr = JSONArray()
        items.forEach { arr.put(JSONObject().put("id", it.id).put("name", it.name).put("notes", it.notes)) }
        prefs.edit().putString("dossiers", arr.toString()).apply()
    }
    fun value(key: String, default: Int) = prefs.getInt(key, default).coerceIn(0, 100)
    fun saveValue(key: String, value: Int) { prefs.edit().putInt(key, value).apply() }
    fun saveCharacter(character: CharacterSettings) {
        prefs.edit().putInt("humor", character.humor).putInt("flirt", character.flirt)
            .putInt("bold", character.bold).putInt("romance", character.romance).apply()
    }
}

class MainActivity : ComponentActivity() {
    var replyRequest by mutableIntStateOf(0)
        private set
    var overlayError by mutableStateOf<String?>(null)

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        consumeReplyIntent(intent)
        val store = LocalStore(applicationContext)
        setContent { ThirteenthApp(store, this) }
    }

    override fun onNewIntent(intent: Intent) {
        super.onNewIntent(intent)
        setIntent(intent)
        consumeReplyIntent(intent)
    }

    private fun consumeReplyIntent(intent: Intent) {
        if (intent.getBooleanExtra("open_reply", false)) {
            replyRequest++
            intent.removeExtra("open_reply")
        }
    }

    fun startOverlay() {
        overlayError = null
        if (!Settings.canDrawOverlays(this)) {
            overlayError = "Сначала разреши показ поверх других приложений."
            return
        }
        try {
            startForegroundService(Intent(this, OverlayService::class.java).setAction(OverlayService.SHOW))
        } catch (_: RuntimeException) {
            overlayError = "Не удалось запустить кнопку. Проверь разрешение поверх приложений и попробуй снова."
        }
    }
}

@Composable
private fun ThirteenthApp(store: LocalStore, activity: MainActivity) {
    val notificationLauncher = rememberLauncherForActivityResult(ActivityResultContracts.RequestPermission()) { granted ->
        if (granted) activity.startOverlay()
        else activity.overlayError = "Разреши уведомления 13TH, чтобы скрывать и отключать кнопку из уведомления."
    }
    val startOverlay = {
        if (Build.VERSION.SDK_INT >= 33 && activity.checkSelfPermission(Manifest.permission.POST_NOTIFICATIONS) != PackageManager.PERMISSION_GRANTED) {
            notificationLauncher.launch(Manifest.permission.POST_NOTIFICATIONS)
        } else activity.startOverlay()
    }
    val permissionLauncher = rememberLauncherForActivityResult(ActivityResultContracts.StartActivityForResult()) {
        if (Settings.canDrawOverlays(activity)) startOverlay()
        else activity.overlayError = "Разрешение поверх приложений не выдано. Кнопка не запущена."
    }
    var tab by rememberSaveable { mutableIntStateOf(if (activity.replyRequest > 0) 2 else 0) }
    LaunchedEffect(activity.replyRequest) { if (activity.replyRequest > 0) tab = 2 }
    var dossiers by remember { mutableStateOf(store.dossiers()) }
    var humor by remember { mutableFloatStateOf(store.value("humor", 100).toFloat()) }
    var flirt by remember { mutableFloatStateOf(store.value("flirt", 100).toFloat()) }
    var bold by remember { mutableFloatStateOf(store.value("bold", 100).toFloat()) }
    var romance by remember { mutableFloatStateOf(store.value("romance", 60).toFloat()) }
    val tabs = listOf("Главная", "Досье", "Ответ", "Характер")
    var quickContext by rememberSaveable { mutableStateOf("") }
    MaterialTheme(colorScheme = darkColorScheme(primary = Crimson, onPrimary = Color.White, background = Void, surface = Graphite, onSurface = Pale, onBackground = Pale)) {
        Scaffold(
            containerColor = Void,
            bottomBar = {
                NavigationBar(containerColor = Color(0xFF141418), tonalElevation = 0.dp) {
                    tabs.forEachIndexed { index, label ->
                        NavigationBarItem(
                            selected = tab == index,
                            onClick = { tab = index },
                            icon = { Text(listOf("⌂", "▤", "✦", "⚙")[index], fontSize = 21.sp, color = if (tab == index) Color.White else Muted) },
                            label = { Text(label, maxLines = 1, fontSize = 11.sp, color = if (tab == index) Color.White else Pale) },
                            colors = NavigationBarItemDefaults.colors(
                                selectedIconColor = Color.White,
                                selectedTextColor = Color.White,
                                unselectedIconColor = Muted,
                                unselectedTextColor = Pale,
                                indicatorColor = Crimson
                            )
                        )
                    }
                }
            }
        ) { insets ->
            Column(
                modifier = Modifier.fillMaxSize().padding(insets).verticalScroll(rememberScrollState()).padding(horizontal = 20.dp, vertical = 12.dp),
                verticalArrangement = Arrangement.spacedBy(12.dp)
            ) {
                Row(verticalAlignment = Alignment.Bottom) {
                    Text("13", color = Pale, fontSize = 34.sp, fontWeight = FontWeight.Black)
                    Text("TH", color = Crimson, fontSize = 34.sp, fontWeight = FontWeight.Black)
                }
                Text("К О Д   З Н А К О М С Т В А", color = Muted, fontSize = 11.sp, letterSpacing = 1.sp)
                HorizontalDivider(color = Outline)
                when (tab) {
                    0 -> {
                        HomeContent(dossiers.size, onDossiers = { tab = 1 }, onReply = { tab = 2 })
                        SectionCard("ПЛАВАЮЩАЯ КНОПКА 13TH") {
                            Text("Нажми ✦ для меню, удерживай для анализа. Android запросит разрешение поверх приложений и уведомления.", color = Muted, fontSize = 14.sp)
                            Text(if (OverlayService.running) {
                                if (OverlayService.visible) "Кнопка активна" else "Кнопка скрыта · можно показать снова"
                            } else "Кнопка отключена", color = Pale)
                            activity.overlayError?.let { Text(it, color = Crimson, fontSize = 13.sp) }
                            Button(onClick = {
                                if (Settings.canDrawOverlays(activity)) {
                                    startOverlay()
                                } else {
                                    permissionLauncher.launch(Intent(Settings.ACTION_MANAGE_OVERLAY_PERMISSION, Uri.parse("package:${activity.packageName}")))
                                }
                            }, modifier = Modifier.fillMaxWidth()) { Text(if (OverlayService.running) "ПОКАЗАТЬ КНОПКУ ✦" else "ВКЛЮЧИТЬ КНОПКУ ✦") }
                            OutlinedButton(onClick = {
                                activity.stopService(Intent(activity, OverlayService::class.java))
                            }, modifier = Modifier.fillMaxWidth()) { Text("ВЫКЛЮЧИТЬ КНОПКУ") }
                        }
                    }
                    1 -> DossiersContent(dossiers, onSave = {
                        dossiers = it
                        store.saveDossiers(it)
                    })
                    2 -> ReplyContent(activity, CharacterSettings(humor.toInt(), flirt.toInt(), bold.toInt(), romance.toInt()), quickContext, onContextChange = { quickContext = it })
                    3 -> CharacterContent(
                        humor, flirt, bold, romance,
                        onHumor = { humor = it; store.saveValue("humor", it.toInt()) },
                        onFlirt = { flirt = it; store.saveValue("flirt", it.toInt()) },
                        onBold = { bold = it; store.saveValue("bold", it.toInt()) },
                        onRomance = { romance = it; store.saveValue("romance", it.toInt()) },
                        onPreset = {
                            humor = it.humor.toFloat(); flirt = it.flirt.toFloat(); bold = it.bold.toFloat(); romance = it.romance.toFloat()
                            store.saveCharacter(it)
                        }
                    )
                }
                Spacer(Modifier.height(20.dp))
            }
        }
    }
}

@Composable
private fun SectionCard(title: String, content: @Composable ColumnScope.() -> Unit) {
    Surface(color = Graphite, shape = RoundedCornerShape(18.dp), modifier = Modifier.fillMaxWidth()) {
        Column(Modifier.padding(16.dp), verticalArrangement = Arrangement.spacedBy(10.dp)) {
            Text(title, color = Crimson, fontWeight = FontWeight.Bold, fontSize = 13.sp, letterSpacing = 1.sp)
            content()
        }
    }
}

@Composable
private fun HomeContent(count: Int, onDossiers: () -> Unit, onReply: () -> Unit) {
    Text("АГЕНТ 13TH", color = Pale, fontSize = 26.sp, fontWeight = FontWeight.Bold)
    Text("Интеллект. Харизма. Искусство диалога.", color = Muted)
    SectionCard("SMART SCREEN ENGINE") {
        Text("Анализировать переписку", color = Pale, fontSize = 22.sp, fontWeight = FontWeight.Bold)
        Text("Распознай экран или снимок из галереи, проверь текст и авторов. Можно вставить диалог вручную.", color = Muted, fontSize = 14.sp)
        Button(onClick = onReply, modifier = Modifier.fillMaxWidth()) { Text("ОТКРЫТЬ КОД ОТВЕТА") }
    }
    SectionCard("ТВОЁ ХРАНИЛИЩЕ") {
        Text("Карточек знакомств: $count", color = Pale, fontSize = 18.sp)
        OutlinedButton(onClick = onDossiers, modifier = Modifier.fillMaxWidth()) { Text("ПЕРЕЙТИ В ДОСЬЕ", color = Pale) }
    }
    Text("13TH · PRIVATE PREVIEW", color = Muted, fontSize = 11.sp)
}

@Composable
private fun DossiersContent(items: List<Dossier>, onSave: (List<Dossier>) -> Unit) {
    var editing by remember { mutableStateOf<Dossier?>(null) }
    var showEditor by remember { mutableStateOf(false) }
    var name by remember { mutableStateOf("") }
    var notes by remember { mutableStateOf("") }
    var deleteCandidate by remember { mutableStateOf<Dossier?>(null) }
    Text("ДОСЬЕ", color = Pale, fontSize = 26.sp, fontWeight = FontWeight.Bold)
    Text("Локальные карточки знакомств. Исходные скриншоты не сохраняются.", color = Muted, fontSize = 14.sp)
    Button(onClick = { editing = null; name = ""; notes = ""; showEditor = true }, modifier = Modifier.fillMaxWidth()) { Text("+ НОВОЕ ЗНАКОМСТВО") }
    if (items.isEmpty()) {
        SectionCard("ПОКА ПУСТО") { Text("Создай первую карточку и запиши важные детали общения.", color = Muted) }
    }
    items.forEach { item ->
        SectionCard("ДОСЬЕ · ${item.id.toString().takeLast(4)}") {
            Text(item.name, color = Pale, fontSize = 20.sp, fontWeight = FontWeight.Bold)
            Text(item.notes.ifBlank { "Заметок пока нет" }, color = Muted, maxLines = 4, overflow = TextOverflow.Ellipsis)
            Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                OutlinedButton(onClick = { editing = item; name = item.name; notes = item.notes; showEditor = true }) { Text("Изменить", color = Pale) }
                TextButton(onClick = { deleteCandidate = item }) { Text("Удалить", color = Crimson) }
            }
        }
    }
    if (showEditor) {
        AlertDialog(
            onDismissRequest = { showEditor = false },
            title = { Text(if (editing == null) "Новое досье" else "Редактировать досье") },
            text = {
                Column(verticalArrangement = Arrangement.spacedBy(10.dp)) {
                    OutlinedTextField(value = name, onValueChange = { name = it }, label = { Text("Имя или псевдоним") }, singleLine = true)
                    OutlinedTextField(value = notes, onValueChange = { notes = it }, label = { Text("Факты и заметки") }, minLines = 3)
                }
            },
            confirmButton = {
                TextButton(enabled = name.isNotBlank(), onClick = {
                    val updated = if (editing == null) items + Dossier(System.currentTimeMillis(), name.trim(), notes.trim())
                    else items.map { if (it.id == editing!!.id) it.copy(name = name.trim(), notes = notes.trim()) else it }
                    onSave(updated)
                    showEditor = false
                }) { Text("Сохранить") }
            },
            dismissButton = { TextButton(onClick = { showEditor = false }) { Text("Отмена") } }
        )
    }
    deleteCandidate?.let { item ->
        AlertDialog(
            onDismissRequest = { deleteCandidate = null },
            title = { Text("Удалить досье?") },
            text = { Text("Карточка «${item.name}» и её заметки будут удалены с устройства.") },
            confirmButton = { TextButton(onClick = { onSave(items.filterNot { it.id == item.id }); deleteCandidate = null }) { Text("Удалить", color = Crimson) } },
            dismissButton = { TextButton(onClick = { deleteCandidate = null }) { Text("Отмена") } }
        )
    }
}

@Composable
private fun ReplyContent(activity: MainActivity, character: CharacterSettings, context: String, onContextChange: (String) -> Unit) {
    val contextStore = remember { PrivateTextStore(activity.applicationContext) }
    var contextStatus by remember { mutableStateOf<String?>(null) }
    Text("КОД ОТВЕТА", color = Pale, fontSize = 26.sp, fontWeight = FontWeight.Bold)
    ScreenInputContent(activity, context, onContextChange)
    SectionCard("КОНТЕКСТ ДИАЛОГА") {
        OutlinedTextField(value = context, onValueChange = onContextChange, modifier = Modifier.fillMaxWidth(), minLines = 4, label = { Text("Вставь сообщение или контекст") })
        Text("Сохраняется только по нажатию, зашифрованно на этом устройстве.", style = MaterialTheme.typography.bodySmall)
        TextButton(enabled = context.isNotBlank() && context.length <= 25000, onClick = {
            contextStatus = runCatching { contextStore.save(context); "Контекст сохранён зашифрованно." }.getOrDefault("Не удалось сохранить контекст.")
        }) { Text("СОХРАНИТЬ КОНТЕКСТ") }
        TextButton(onClick = {
            runCatching { contextStore.load() }.fold(onSuccess = { saved ->
                if (saved.isNotEmpty()) { onContextChange(saved); contextStatus = "Сохранённый контекст восстановлен." }
                else contextStatus = "Сохранённого контекста пока нет."
            }, onFailure = { contextStatus = "Сохранённый контекст не удалось расшифровать. Файл не удалён; текущий текст сохранён." })
        }) { Text("ВОССТАНОВИТЬ КОНТЕКСТ") }
        TextButton(onClick = { contextStore.clear(); contextStatus = "Сохранённый контекст удалён. Поле ввода не изменено." }) { Text("УДАЛИТЬ СОХРАНЁННЫЙ КОНТЕКСТ") }
        contextStatus?.let { Text(it, style = MaterialTheme.typography.bodySmall) }
    }
    IntelligenceContent(activity, context, onContextChange, character)
}

@Composable
private fun CharacterContent(
    humor: Float, flirt: Float, bold: Float, romance: Float,
    onHumor: (Float) -> Unit, onFlirt: (Float) -> Unit, onBold: (Float) -> Unit, onRomance: (Float) -> Unit,
    onPreset: (CharacterSettings) -> Unit
) {
    Text("ХАРАКТЕР", color = Pale, fontSize = 26.sp, fontWeight = FontWeight.Bold)
    Text("Настройки сохраняются на этом устройстве.", color = Muted)
    val current = CharacterSettings(humor.toInt(), flirt.toInt(), bold.toInt(), romance.toInt())
    SectionCard("ПРЕСЕТЫ") {
        Text("Выбран: ${CharacterPresets.firstOrNull { it.settings == current }?.label ?: "Свои настройки"}")
        CharacterPresets.chunked(2).forEach { row ->
            Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                row.forEach { preset -> OutlinedButton(onClick = { onPreset(preset.settings) }, modifier = Modifier.weight(1f)) { Text(preset.label) } }
            }
        }
    }
    SectionCard("ТВОЙ СТИЛЬ 13TH") {
        StyleSlider("Юмор", humor, onHumor)
        StyleSlider("Флирт", flirt, onFlirt)
        StyleSlider("Смелость", bold, onBold)
        StyleSlider("Романтика", romance, onRomance)
        Text("0% отключает черту, 100% усиливает её. Смелость — степень инициативы. Даже максимум сохраняет право собеседницы отказаться. Настройки действуют при следующей генерации или переработке.", color = Muted, style = MaterialTheme.typography.bodySmall)
    }
    SectionCard("ПРАВИЛА АГЕНТА") {
        Text("Три разных варианта ответа · короткие сообщения · финальная отправка только пользователем.", color = Pale, fontSize = 14.sp)
        Text("Даже 100% интенсивности не отменяют уважения к границам собеседницы.", color = Muted, fontSize = 13.sp)
    }
}

@Composable
private fun StyleSlider(label: String, value: Float, onChange: (Float) -> Unit) {
    Column(verticalArrangement = Arrangement.spacedBy(2.dp)) {
        Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.SpaceBetween) {
            Text(label, color = Pale)
            Text("${value.toInt()}%", color = Crimson, fontWeight = FontWeight.Bold)
        }
        CleanSlider(value, Modifier.testTag("character-$label"), onChange = onChange)
    }
}

@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun CleanSlider(value: Float, modifier: Modifier = Modifier, onChange: (Float) -> Unit) {
    Slider(
        value = value.coerceIn(0f, 100f),
        modifier = modifier,
        onValueChange = onChange,
        valueRange = 0f..100f,
        thumb = {
            Box(Modifier.size(18.dp).background(Crimson, CircleShape))
        },
        track = { state ->
            SliderDefaults.Track(
                sliderState = state,
                modifier = Modifier.height(8.dp),
                colors = SliderDefaults.colors(activeTrackColor = Crimson, inactiveTrackColor = Color(0xFF555560)),
                thumbTrackGapSize = 0.dp
            )
        }
    )
}
