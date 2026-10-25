package com.thirteenth.codedating

import android.graphics.*
import android.media.ExifInterface
import android.util.Base64
import androidx.core.content.FileProvider
import androidx.test.ext.junit.runners.AndroidJUnit4
import androidx.test.platform.app.InstrumentationRegistry
import org.junit.Assert.*
import org.junit.Test
import org.junit.runner.RunWith
import java.io.File

@RunWith(AndroidJUnit4::class)
class CloudAttachmentTest {
    private val context = InstrumentationRegistry.getInstrumentation().targetContext
    private fun uri(file: File) = FileProvider.getUriForFile(context, "${context.packageName}.qa", file)
    private fun file(name: String) = File(File(context.cacheDir, "qa").apply { mkdirs() }, name)

    @Test fun cloudImageNormalizationHonorsExifAndBounds() {
        val input = file("cloud-rotation.jpg")
        val bitmap = Bitmap.createBitmap(2400, 1200, Bitmap.Config.ARGB_8888)
        bitmap.eraseColor(Color.RED)
        try {
            input.outputStream().use { bitmap.compress(Bitmap.CompressFormat.JPEG, 95, it) }
            ExifInterface(input.absolutePath).apply { setAttribute(ExifInterface.TAG_ORIENTATION, ExifInterface.ORIENTATION_ROTATE_90.toString()); saveAttributes() }
            val selected = CloudAttachment.image(context, uri(input))
            val bytes = Base64.decode(selected.base64, Base64.NO_WRAP)
            val decoded = BitmapFactory.decodeByteArray(bytes, 0, bytes.size)
            try {
                assertTrue(decoded.height > decoded.width)
                assertTrue(decoded.width <= 1600 && decoded.height <= 1600)
                assertTrue(bytes.size <= 2 * 1024 * 1024)
                assertEquals("image/jpeg", selected.json().getString("mime_type"))
                assertFalse(selected.toString().contains(selected.base64))
            } finally { decoded.recycle() }
        } finally { bitmap.recycle(); input.delete() }
    }

    @Test fun voiceFormatIsDetectedFromDataAndUnsupportedFilesAreRejected() {
        val input = file("cloud-voice.dat")
        try {
            input.writeBytes("OggS".toByteArray() + ByteArray(40))
            val selected = CloudAttachment.audio(context, uri(input))
            assertEquals("ogg", selected.format)
            assertFalse(selected.toString().contains(selected.base64))
            input.writeText("This is not an audio file and must not be uploaded")
            assertTrue(runCatching { CloudAttachment.audio(context, uri(input)) }.isFailure)
        } finally { input.delete() }
    }
}
