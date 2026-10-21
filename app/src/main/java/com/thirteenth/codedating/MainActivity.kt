package com.thirteenth.codedating

import android.os.Bundle
import androidx.activity.ComponentActivity
import androidx.activity.compose.setContent
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp

private val Void = Color(0xFF09090B)
private val Graphite = Color(0xFF1C1C22)
private val Crimson = Color(0xFFE52535)
private val Pale = Color(0xFFE8E8EA)
private val Muted = Color(0xFFAAAAAF)

class MainActivity : ComponentActivity() {
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        setContent { DatingApp() }
    }
}

@Composable
private fun DatingApp() {
    var selected by remember { mutableStateOf(0) }
    val tabs = listOf("Главная", "Досье", "Код ответа", "Характер")
    MaterialTheme(colorScheme = darkColorScheme(primary = Crimson, background = Void, surface = Graphite, onBackground = Pale, onSurface = Pale)) {
        Column(
            modifier = Modifier.fillMaxSize().background(Void).statusBarsPadding().navigationBarsPadding().padding(20.dp),
            verticalArrangement = Arrangement.spacedBy(18.dp)
        ) {
            Text("13TH", color = Pale, fontSize = 38.sp, fontWeight = FontWeight.Black)
            Text("КОД ЗНАКОМСТВА", color = Crimson, fontSize = 13.sp, letterSpacing = 3.sp)
            HorizontalDivider(color = Color(0xFF373039))
            when (selected) {
                0 -> HomeScreen()
                1 -> PlaceholderPanel("ДОСЬЕ", "Карточки знакомств и умная память — следующий этап разработки.")
                2 -> ReplyScreen()
                else -> PlaceholderPanel("ХАРАКТЕР", "Настройка стиля и интенсивности ответов — следующий этап разработки.")
            }
            Spacer(Modifier.weight(1f))
            Row(horizontalArrangement = Arrangement.spacedBy(6.dp), modifier = Modifier.fillMaxWidth()) {
                tabs.forEachIndexed { index, name ->
                    val isActive = selected == index
                    Button(
                        onClick = { selected = index },
                        modifier = Modifier.weight(1f),
                        contentPadding = PaddingValues(horizontal = 2.dp, vertical = 8.dp),
                        colors = ButtonDefaults.buttonColors(containerColor = if (isActive) Crimson else Graphite)
                    ) { Text(name, fontSize = 10.sp, textAlign = TextAlign.Center, maxLines = 1) }
                }
            }
        }
    }
}

@Composable
private fun HomeScreen() {
    Column(verticalArrangement = Arrangement.spacedBy(14.dp)) {
        Text("ТВОЙ АГЕНТ ГОТОВ", color = Pale, fontWeight = FontWeight.Bold, fontSize = 19.sp)
        Text("Интеллект. Харизма. Искусство диалога.", color = Muted)
        Surface(color = Graphite, shape = RoundedCornerShape(16.dp)) {
            Column(Modifier.fillMaxWidth().padding(18.dp), verticalArrangement = Arrangement.spacedBy(12.dp)) {
                Text("SMART SCREEN ENGINE", color = Crimson, fontSize = 11.sp)
                Text("Расшифровать диалог", color = Pale, fontSize = 22.sp, fontWeight = FontWeight.Bold)
                Text("Анализ экрана будет добавлен после внедрения разрешений и прозрачного управления захватом.", color = Muted)
                Text("Пока доступен прототип интерфейса.", color = Pale)
            }
        }
    }
}

@Composable
private fun ReplyScreen() {
    var draft by remember { mutableStateOf("") }
    var intensity by remember { mutableFloatStateOf(70f) }
    Column(verticalArrangement = Arrangement.spacedBy(12.dp)) {
        Text("КОД ОТВЕТА", color = Pale, fontSize = 22.sp, fontWeight = FontWeight.Bold)
        OutlinedTextField(value = draft, onValueChange = { draft = it }, label = { Text("Текст или контекст") }, modifier = Modifier.fillMaxWidth(), minLines = 3)
        Text("Смелость: ${intensity.toInt()}%", color = Muted)
        Slider(value = intensity, onValueChange = { intensity = it }, valueRange = 0f..100f)
        Text("Демо-режим. Генерация через ИИ будет подключена отдельно. Ничего не отправляется автоматически.", color = Muted, fontSize = 12.sp)
    }
}

@Composable
private fun PlaceholderPanel(title: String, body: String) {
    Surface(color = Graphite, shape = RoundedCornerShape(16.dp)) {
        Column(Modifier.fillMaxWidth().padding(18.dp), verticalArrangement = Arrangement.spacedBy(12.dp)) {
            Text(title, color = Crimson, fontWeight = FontWeight.Bold, fontSize = 20.sp)
            Text(body, color = Pale)
        }
    }
}
