package com.thirteenth.codedating

import org.junit.Assert.*
import org.junit.Test

class CharacterSettingsTest {
    @Test fun levelsRejectOutOfRangeValuesForEveryTrait() {
        listOf(-1, 101).forEach { value ->
            listOf({ CharacterSettings(humor = value) }, { CharacterSettings(flirt = value) }, { CharacterSettings(bold = value) }, { CharacterSettings(romance = value) }).forEach {
                assertTrue(runCatching(it).isFailure)
            }
        }
        assertEquals(0, CharacterSettings(humor = 0).humor)
        assertEquals(100, CharacterSettings(flirt = 100).flirt)
    }
    @Test fun presetsAreDistinctAndCustomValuesRemainExact() {
        assertEquals(4, CharacterPresets.map { it.settings }.distinct().size)
        val custom = CharacterSettings(33, 44, 55, 66)
        assertFalse(CharacterPresets.any { it.settings == custom })
        assertEquals(custom, custom.copy())
    }
}
