package com.thirteenth.codedating

import android.graphics.*
import androidx.test.ext.junit.runners.AndroidJUnit4
import androidx.test.platform.app.InstrumentationRegistry
import androidx.core.content.FileProvider
import android.os.SystemClock
import java.io.File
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
    @Test fun interruptedModelExtractionRecoversAndBlankImageProducesEmptyReview() {
        val image = Bitmap.createBitmap(640, 800, Bitmap.Config.ARGB_8888)
        image.eraseColor(Color.BLACK)
        val model = File(context.noBackupFilesDir, "ocr/tessdata/rus.traineddata")
        model.parentFile!!.mkdirs(); model.writeText("interrupted extraction")
        try {
            assertTrue(LocalOcr.recognize(context, image).messages.isEmpty())
            assertEquals(3861738L, model.length())
        } finally { image.recycle() }
    }
    @Test fun galleryContentUriIsDecodedAndInvalidInputKeepsManualFallback() {
        val instrumentation = InstrumentationRegistry.getInstrumentation()
        val directory = File(context.cacheDir, "qa").apply { mkdirs() }
        val file = File(directory, "gallery-fixture.png")
        val bitmap = Bitmap.createBitmap(1200, 1400, Bitmap.Config.ARGB_8888)
        try {
            val canvas = Canvas(bitmap); canvas.drawColor(Color.WHITE)
            canvas.drawText("Привет Мария", 100f, 300f, Paint(Paint.ANTI_ALIAS_FLAG).apply { textSize = 60f; color = Color.BLACK })
            file.outputStream().use { bitmap.compress(Bitmap.CompressFormat.PNG, 100, it) }
            val uri = FileProvider.getUriForFile(context, "${context.packageName}.qa", file)
            instrumentation.runOnMainSync { ScreenInput.clear(); ScreenInput.gallery(context, uri) }
            fun await() {
                val end = SystemClock.uptimeMillis() + 60000
                var busy = true
                while (busy && SystemClock.uptimeMillis() < end) {
                    instrumentation.runOnMainSync { busy = ScreenInput.busy }; SystemClock.sleep(100)
                }
                assertFalse("Gallery processing timed out", busy)
            }
            await()
            instrumentation.runOnMainSync {
                assertTrue(ScreenInput.draft.asText().contains("Привет", true))
                ScreenInput.gallery(context, uri.buildUpon().path("/qa/missing.png").build())
            }
            await()
            instrumentation.runOnMainSync {
                assertTrue(ScreenInput.status!!.contains("вручную"))
                assertTrue("Previous review must survive a failed import", ScreenInput.draft.asText().contains("Привет", true))
            }
        } finally { bitmap.recycle(); file.delete(); instrumentation.runOnMainSync { ScreenInput.clear() } }
    }
}
