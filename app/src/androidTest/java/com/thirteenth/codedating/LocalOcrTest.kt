package com.thirteenth.codedating

import android.graphics.*
import androidx.test.ext.junit.runners.AndroidJUnit4
import androidx.test.platform.app.InstrumentationRegistry
import org.junit.Assert.*
import org.junit.Test
import org.junit.runner.RunWith

@RunWith(AndroidJUnit4::class)
class LocalOcrTest {
    private val context = InstrumentationRegistry.getInstrumentation().targetContext
    @Test fun actualNativeOcrReadsCyrillicEnglishOrderAndRoleSuggestions() {
        for (dark in listOf(false, true)) {
            val bitmap = Bitmap.createBitmap(1000, 1400, Bitmap.Config.ARGB_8888)
            try {
                val canvas = Canvas(bitmap)
                canvas.drawColor(if (dark) Color.BLACK else Color.WHITE)
                val paint = Paint(Paint.ANTI_ALIAS_FLAG).apply { color = if (dark) Color.WHITE else Color.BLACK; textSize = 42f; typeface = Typeface.create("sans-serif", Typeface.NORMAL) }
                canvas.drawText("Мария", 350f, 100f, paint)
                canvas.drawText("Привет! Как дела?", 40f, 350f, paint)
                canvas.drawText("Hello Maria", 650f, 650f, paint)
                val draft = LocalOcr.recognize(context, bitmap)
                val text = draft.messages.joinToString(" ") { it.text }
                assertTrue("Cyrillic greeting was not recognized ($dark): $text", text.contains("Привет", true))
                assertTrue("English was not recognized ($dark): $text", text.contains("Hello", true))
                assertTrue(draft.messages.indexOfFirst { it.text.contains("Привет", true) } < draft.messages.indexOfFirst { it.text.contains("Hello", true) })
                assertEquals(Speaker.INCOMING, draft.messages.first { it.text.contains("Привет", true) }.speaker)
                assertEquals(Speaker.OUTGOING, draft.messages.first { it.text.contains("Hello", true) }.speaker)
            } finally { bitmap.recycle() }
        }
    }
    @Test fun blankImageProducesEmptyReview() {
        val image = Bitmap.createBitmap(640, 800, Bitmap.Config.ARGB_8888)
        image.eraseColor(Color.BLACK)
        try { assertTrue(LocalOcr.recognize(context, image).messages.isEmpty()) } finally { image.recycle() }
    }
}
