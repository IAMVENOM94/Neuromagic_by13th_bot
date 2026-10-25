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
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.outlined.Home
import androidx.compose.material.icons.outlined.FolderOpen
import androidx.compose.material.icons.outlined.Forum
import androidx.compose.material.icons.outlined.Tune
import androidx.compose.foundation.ScrollState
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
import androidx.compose.ui.platform.LocalFocusManager
import androidx.compose.ui.platform.LocalSoftwareKeyboardController
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import org.json.JSONArray
import org.json.JSONObject

private val Void = ThirteenthPalette.Background
private val Graphite = ThirteenthPalette.Card
private val Crimson = ThirteenthPalette.Accent
private val Pale = ThirteenthPalette.Text
private val Muted = ThirteenthPalette.Muted
private val Outline = ThirteenthPalette.Outline

private class LocalStore(context: Context) {
    private val prefs = context.getSharedPreferences("13th_private_v1", Context.MODE_PRIVATE)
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
    val dossierRepository = remember { DossierRepository(activity.applicationContext) }
    val initialDossiers = remember { runCatching { dossierRepository.load() } }
    var dossierCollection by remember { mutableStateOf(initialDossiers.getOrDefault(DossierCollection())) }
    var dossierStorageError by remember { mutableStateOf(if (initialDossiers.isFailure) "Не удалось открыть или перенести досье." else null) }
    var dossierSaveError by remember { mutableStateOf<String?>(null) }
    val saveDossiers: (DossierCollection) -> Boolean = { updated ->
        runCatching { dossierRepository.save(updated) }.fold(onSuccess = { dossierCollection = updated; dossierSaveError = null; true },
            onFailure = { dossierSaveError = "Не удалось сохранить досье. Исходные данные и текущий черновик не удалены."; false })
    }
    var humor by remember { mutableFloatStateOf(store.value("humor", 100).toFloat()) }
    var flirt by remember { mutableFloatStateOf(store.value("flirt", 100).toFloat()) }
    var bold by remember { mutableFloatStateOf(store.value("bold", 100).toFloat()) }
    var romance by remember { mutableFloatStateOf(store.value("romance", 60).toFloat()) }
    val tabs = listOf("Главная", "Досье", "Ответ", "Характер")
    var quickContext by rememberSaveable { mutableStateOf("") }
    val focus = LocalFocusManager.current
    val keyboard = LocalSoftwareKeyboardController.current
    val scroll = rememberSaveable(tab, saver = ScrollState.Saver) { ScrollState(0) }
    ThirteenthTheme {
        Scaffold(
            containerColor = Void,
            bottomBar = {
                NavigationBar(containerColor = Color(0xFF141418), tonalElevation = 0.dp) {
                    tabs.forEachIndexed { index, label ->
                        NavigationBarItem(
                            selected = tab == index,
                            onClick = { focus.clearFocus(); keyboard?.hide(); tab = index },
                            icon = { Icon(listOf(Icons.Outlined.Home, Icons.Outlined.FolderOpen, Icons.Outlined.Forum, Icons.Outlined.Tune)[index], contentDescription = null) },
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
            Box(Modifier.fillMaxSize().padding(insets)) {
            Column(
                modifier = Modifier.align(Alignment.TopCenter).widthIn(max = 680.dp).fillMaxWidth().fillMaxHeight().verticalScroll(scroll).testTag("app-scroll").padding(horizontal = 16.dp, vertical = 12.dp),
                verticalArrangement = Arrangement.spacedBy(12.dp)
            ) {
                Row(verticalAlignment = Alignment.CenterVertically) {
                    Text("13", color = Pale, fontSize = 30.sp, fontWeight = FontWeight.Black)
                    Text("TH", color = Crimson, fontSize = 30.sp, fontWeight = FontWeight.Black)
                    Spacer(Modifier.width(12.dp))
                    Text("КОД ЗНАКОМСТВА", color = Muted, fontSize = 10.sp, letterSpacing = 1.sp)
                }
                HorizontalDivider(color = Outline)
                when (tab) {
                    0 -> {
                        HomeContent(if (dossierStorageError == null) dossierCollection.items.size else null, onDossiers = { tab = 1 }, onReply = { tab = 2 })
                        SectionCard("ПЛАВАЮЩАЯ КНОПКА 13TH") {
                            Text("Нажми ✦ для меню, удерживай для анализа. Android запросит разрешение поверх приложений и уведомления.", color = Muted, fontSize = 14.sp)
                            Text(if (OverlayService.running) {
                                if (OverlayService.visible) "Кнопка активна" else "Кнопка скрыта · можно показать снова"
                            } else "Кнопка отключена", color = Pale)
                            activity.overlayError?.let { Text(it, color = MaterialTheme.colorScheme.error, fontSize = 13.sp) }
                            Button(onClick = {
                                if (Settings.canDrawOverlays(activity)) {
                                    startOverlay()
                                } else {
                                    permissionLauncher.launch(Intent(Settings.ACTION_MANAGE_OVERLAY_PERMISSION, Uri.parse("package:${activity.packageName}")))
                                }
                            }, modifier = Modifier.fillMaxWidth()) { Text(if (OverlayService.running) "ПОКАЗАТЬ КНОПКУ ✦" else "ВКЛЮЧИТЬ КНОПКУ ✦") }
                            AppOutlinedButton(onClick = {
                                activity.stopService(Intent(activity, OverlayService::class.java))
                            }, modifier = Modifier.fillMaxWidth()) { Text("ВЫКЛЮЧИТЬ КНОПКУ") }
                        }
                    }
                    1 -> {
                        dossierSaveError?.let { Text(it, color = MaterialTheme.colorScheme.error) }
                        DossiersContent(dossierCollection, dossierStorageError, onRetry = {
                            runCatching { dossierRepository.load() }.fold(onSuccess = { dossierCollection = it; dossierStorageError = null },
                                onFailure = { dossierStorageError = "Не удалось открыть или перенести досье. Данные не удалены." })
                        }, onSave = saveDossiers)
                    }
                    2 -> ReplyContent(activity, CharacterSettings(humor.toInt(), flirt.toInt(), bold.toInt(), romance.toInt()), quickContext,
                        onContextChange = { quickContext = it }, dossier = dossierCollection.selected, onDossiers = { tab = 1 },
                        onClearSelection = { saveDossiers(dossierCollection.copy(selectedId = null)) },
                        onUpdateDossier = { updated -> saveDossiers(dossierCollection.copy(items = dossierCollection.items.map { if (it.id == updated.id) updated else it })) })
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
                Spacer(Modifier.height(16.dp))
            }
            }
        }
    }
}

@Composable
private fun SectionCard(title: String, modifier: Modifier = Modifier, content: @Composable ColumnScope.() -> Unit) {
    Surface(color = Graphite, shape = RoundedCornerShape(18.dp), modifier = modifier.fillMaxWidth()) {
        Column(Modifier.padding(16.dp), verticalArrangement = Arrangement.spacedBy(10.dp)) {
            Text(title, color = Pale, fontWeight = FontWeight.Bold, fontSize = 13.sp, letterSpacing = 1.sp)
            content()
        }
    }
}

@Composable
private fun HomeContent(count: Int?, onDossiers: () -> Unit, onReply: () -> Unit) {
    Text("УВЕРЕННЕЕ В ДИАЛОГЕ", color = Pale, style = MaterialTheme.typography.headlineMedium)
    Text("Контекст, твой стиль и последнее слово — за тобой.", color = Muted)
    SectionCard("SMART SCREEN ENGINE") {
        Text("Анализировать переписку", color = Pale, fontSize = 22.sp, fontWeight = FontWeight.Bold)
        Text("Распознай экран или снимок из галереи, проверь текст и авторов. Можно вставить диалог вручную.", color = Muted, fontSize = 14.sp)
        Button(onClick = onReply, modifier = Modifier.fillMaxWidth()) { Text("ОТКРЫТЬ КОД ОТВЕТА") }
    }
    SectionCard("ТВОЁ ХРАНИЛИЩЕ") {
        Text(if (count == null) "Досье требуют проверки: открой хранилище." else "Карточек знакомств: $count", color = Pale, fontSize = 18.sp)
        AppOutlinedButton(onClick = onDossiers, modifier = Modifier.fillMaxWidth()) { Text("ПЕРЕЙТИ В ДОСЬЕ", color = Pale) }
    }
    Text("13TH · ТОЛЬКО ТЫ ОТПРАВЛЯЕШЬ СООБЩЕНИЯ", color = Muted, fontSize = 10.sp)
}

@Composable
private fun ReplyContent(activity: MainActivity, character: CharacterSettings, context: String, onContextChange: (String) -> Unit,
    dossier: Dossier?, onDossiers: () -> Unit, onClearSelection: () -> Unit, onUpdateDossier: (Dossier) -> Boolean) {
    val contextStore = remember { PrivateTextStore(activity.applicationContext) }
    var contextStatus by remember { mutableStateOf<String?>(null) }
    Text("КОД ОТВЕТА", color = Pale, fontSize = 26.sp, fontWeight = FontWeight.Bold)
    ScreenInputContent(activity, context, onContextChange)
    SectionCard("КОНТЕКСТ ДИАЛОГА", Modifier.testTag("context-card")) {
        OutlinedTextField(colors = appFieldColors(), value = context, onValueChange = onContextChange, modifier = Modifier.fillMaxWidth(), minLines = 4, label = { Text("Вставь сообщение или контекст") })
        Text("Сохраняется только по нажатию, зашифрованно на этом устройстве.", style = MaterialTheme.typography.bodySmall)
        AppTextButton(enabled = context.isNotBlank() && context.length <= 25000, onClick = {
            contextStatus = runCatching { contextStore.save(context); "Контекст сохранён зашифрованно." }.getOrDefault("Не удалось сохранить контекст.")
        }) { Text("СОХРАНИТЬ КОНТЕКСТ") }
        AppTextButton(onClick = {
            runCatching { contextStore.load() }.fold(onSuccess = { saved ->
                if (saved.isNotEmpty()) { onContextChange(saved); contextStatus = "Сохранённый контекст восстановлен." }
                else contextStatus = "Сохранённого контекста пока нет."
            }, onFailure = { contextStatus = "Сохранённый контекст не удалось расшифровать. Файл не удалён; текущий текст сохранён." })
        }) { Text("ВОССТАНОВИТЬ КОНТЕКСТ") }
        AppTextButton(onClick = { contextStore.clear(); contextStatus = "Сохранённый контекст удалён. Поле ввода не изменено." }) { Text("УДАЛИТЬ СОХРАНЁННЫЙ КОНТЕКСТ") }
        contextStatus?.let { Text(it, style = MaterialTheme.typography.bodySmall) }
    }
    SelectedDossierContent(dossier, context, onDossiers, onClearSelection, onUpdateDossier)
    RelationshipProgressContent(dossier, context, onDossiers, onUpdateDossier)
    IntelligenceContent(activity, context, onContextChange, character, dossier)
}

@Composable
private fun CharacterContent(
    humor: Float, flirt: Float, bold: Float, romance: Float,
    onHumor: (Float) -> Unit, onFlirt: (Float) -> Unit, onBold: (Float) -> Unit, onRomance: (Float) -> Unit,
    onPreset: (CharacterSettings) -> Unit
) {
    Text("ХАРАКТЕР", color = Pale, fontSize = 26.sp, fontWeight = FontWeight.Bold)
    Text("Сохраняется автоматически. Действует при следующем запросе.", color = Muted)
    val current = CharacterSettings(humor.toInt(), flirt.toInt(), bold.toInt(), romance.toInt())
    SectionCard("ПРЕСЕТЫ") {
        Text("Выбран: ${CharacterPresets.firstOrNull { it.settings == current }?.label ?: "Свои настройки"}")
        CharacterPresets.chunked(2).forEach { row ->
            Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                row.forEach { preset -> AppOutlinedButton(onClick = { onPreset(preset.settings) }, modifier = Modifier.weight(1f)) { Text(preset.label) } }
            }
        }
    }
    SectionCard("ТВОЙ СТИЛЬ 13TH", Modifier.testTag("character-controls")) {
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
            Text("${value.toInt()}%", color = Pale, fontWeight = FontWeight.Bold)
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
                drawStopIndicator = null,
                thumbTrackGapSize = 0.dp
            )
        }
    )
}
