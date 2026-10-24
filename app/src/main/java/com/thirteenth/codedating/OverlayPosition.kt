package com.thirteenth.codedating

import kotlin.math.roundToInt

internal data class OverlayBounds(val left: Int, val top: Int, val right: Int, val bottom: Int) {
    fun clamp(x: Int, y: Int, width: Int, height: Int): Pair<Int, Int> =
        x.coerceIn(left, (right - width).coerceAtLeast(left)) to
            y.coerceIn(top, (bottom - height).coerceAtLeast(top))

    fun restore(fractionX: Float, fractionY: Float, width: Int, height: Int): Pair<Int, Int> =
        clamp(
            left + ((right - left - width).coerceAtLeast(0) * fractionX.coerceIn(0f, 1f)).roundToInt(),
            top + ((bottom - top - height).coerceAtLeast(0) * fractionY.coerceIn(0f, 1f)).roundToInt(),
            width, height
        )

    fun fractions(x: Int, y: Int, width: Int, height: Int): Pair<Float, Float> {
        val (safeX, safeY) = clamp(x, y, width, height)
        return (safeX - left).toFloat() / (right - left - width).coerceAtLeast(1) to
            (safeY - top).toFloat() / (bottom - top - height).coerceAtLeast(1)
    }
}
