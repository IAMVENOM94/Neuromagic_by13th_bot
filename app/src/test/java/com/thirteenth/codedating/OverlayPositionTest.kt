package com.thirteenth.codedating

import org.junit.Assert.assertEquals
import org.junit.Test

class OverlayPositionTest {
    @Test fun clampsAllEdgesIncludingSystemBars() {
        val bounds = OverlayBounds(10, 30, 1080, 2300)
        assertEquals(10 to 30, bounds.clamp(-200, -300, 156, 156))
        assertEquals(924 to 2144, bounds.clamp(2000, 5000, 156, 156))
        assertEquals(500 to 600, bounds.clamp(500, 600, 156, 156))
    }

    @Test fun positionSurvivesRotationAsRelativeCoordinates() {
        val portrait = OverlayBounds(0, 24, 1080, 2300)
        val landscape = OverlayBounds(24, 0, 2300, 1080)
        val fractions = portrait.fractions(924, 24, 156, 156)
        assertEquals(1f, fractions.first, 0f)
        assertEquals(0f, fractions.second, 0f)
        assertEquals(2144 to 0, landscape.restore(fractions.first, fractions.second, 156, 156))
        assertEquals(924 to 24, portrait.restore(fractions.first, fractions.second, 156, 156))
    }

    @Test fun roundTripDoesNotLosePosition() {
        val bounds = OverlayBounds(0, 30, 1080, 2300)
        val fractions = bounds.fractions(463, 1240, 156, 156)
        assertEquals(463 to 1240, bounds.restore(fractions.first, fractions.second, 156, 156))
    }

    @Test fun tinyWindowCannotCauseInvalidCoerceRangeOrDivisionByZero() {
        val bounds = OverlayBounds(10, 20, 30, 40)
        assertEquals(10 to 20, bounds.clamp(500, 900, 156, 156))
        assertEquals(0f to 0f, bounds.fractions(500, 900, 156, 156))
        assertEquals(10 to 20, bounds.restore(1f, 1f, 156, 156))
    }

    @Test fun outOfRangeStoredCoordinatesAreClamped() {
        val bounds = OverlayBounds(0, 20, 500, 1000)
        assertEquals(448 to 20, bounds.restore(5f, -2f, 52, 52))
    }
}
