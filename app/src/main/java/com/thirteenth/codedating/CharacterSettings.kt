package com.thirteenth.codedating

data class CharacterSettings(val humor: Int = 50, val flirt: Int = 50, val bold: Int = 50, val romance: Int = 50) {
    init { require(listOf(humor, flirt, bold, romance).all { it in 0..100 }) }
}
data class CharacterPreset(val label: String, val settings: CharacterSettings)
val CharacterPresets = listOf(
    CharacterPreset("Спокойный", CharacterSettings(20, 10, 25, 15)),
    CharacterPreset("Игривый", CharacterSettings(80, 65, 55, 35)),
    CharacterPreset("Инициативный", CharacterSettings(45, 55, 85, 25)),
    CharacterPreset("Тёплый", CharacterSettings(30, 45, 40, 80))
)
