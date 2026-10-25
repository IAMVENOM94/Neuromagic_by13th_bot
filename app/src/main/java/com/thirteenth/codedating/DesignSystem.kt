package com.thirteenth.codedating

import androidx.compose.foundation.layout.ColumnScope
import androidx.compose.foundation.layout.RowScope
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.*
import androidx.compose.runtime.Composable
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.font.FontFamily
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp

object ThirteenthPalette {
    val Background = Color(0xFF09090B)
    val Card = Color(0xFF1C1C22)
    val Accent = Color(0xFFE52535)
    val Text = Color(0xFFE8E8EA)
    val Muted = Color(0xFFB7B7C0)
    val Outline = Color(0xFF6B6B78)
}

@Composable fun ThirteenthTheme(content: @Composable () -> Unit) {
    MaterialTheme(colorScheme = darkColorScheme(primary = ThirteenthPalette.Accent, onPrimary = Color.White,
        background = ThirteenthPalette.Background, onBackground = ThirteenthPalette.Text,
        surface = ThirteenthPalette.Card, onSurface = ThirteenthPalette.Text,
        surfaceVariant = Color(0xFF26262D), onSurfaceVariant = ThirteenthPalette.Muted,
        outline = ThirteenthPalette.Outline, secondary = ThirteenthPalette.Text, onSecondary = ThirteenthPalette.Background,
        surfaceTint = Color.Transparent),
        typography = Typography(
            headlineMedium = TextStyle(fontFamily = FontFamily.SansSerif, fontSize = 26.sp, lineHeight = 32.sp, fontWeight = FontWeight.Bold),
            titleLarge = TextStyle(fontFamily = FontFamily.SansSerif, fontSize = 21.sp, lineHeight = 27.sp, fontWeight = FontWeight.SemiBold),
            titleMedium = TextStyle(fontFamily = FontFamily.SansSerif, fontSize = 16.sp, lineHeight = 22.sp, fontWeight = FontWeight.SemiBold),
            bodyLarge = TextStyle(fontSize = 16.sp, lineHeight = 23.sp), bodyMedium = TextStyle(fontSize = 14.sp, lineHeight = 21.sp),
            bodySmall = TextStyle(fontSize = 12.sp, lineHeight = 18.sp), labelLarge = TextStyle(fontSize = 13.sp, lineHeight = 18.sp, fontWeight = FontWeight.SemiBold)),
        shapes = Shapes(small = RoundedCornerShape(12.dp), medium = RoundedCornerShape(20.dp), large = RoundedCornerShape(24.dp)), content = content)
}

@Composable fun AppCard(modifier: Modifier = Modifier, content: @Composable ColumnScope.() -> Unit) {
    Card(modifier = modifier, shape = RoundedCornerShape(20.dp), colors = CardDefaults.cardColors(containerColor = ThirteenthPalette.Card), content = content)
}

@Composable fun AppTextButton(onClick: () -> Unit, modifier: Modifier = Modifier, enabled: Boolean = true, content: @Composable RowScope.() -> Unit) {
    TextButton(onClick = onClick, modifier = modifier, enabled = enabled,
        colors = ButtonDefaults.textButtonColors(contentColor = ThirteenthPalette.Text), content = content)
}

@Composable fun AppOutlinedButton(onClick: () -> Unit, modifier: Modifier = Modifier, enabled: Boolean = true, content: @Composable RowScope.() -> Unit) {
    OutlinedButton(onClick = onClick, modifier = modifier, enabled = enabled,
        contentPadding = PaddingValues(horizontal = 10.dp, vertical = 8.dp),
        colors = ButtonDefaults.outlinedButtonColors(contentColor = ThirteenthPalette.Text), content = content)
}

@Composable fun appFieldColors() = OutlinedTextFieldDefaults.colors(focusedLabelColor = ThirteenthPalette.Text,
    unfocusedLabelColor = ThirteenthPalette.Muted, focusedBorderColor = ThirteenthPalette.Accent,
    unfocusedBorderColor = ThirteenthPalette.Outline)
