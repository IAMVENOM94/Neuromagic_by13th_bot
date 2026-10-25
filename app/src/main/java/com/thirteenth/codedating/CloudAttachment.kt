package com.thirteenth.codedating

import android.content.Context
import android.graphics.*
import androidx.exifinterface.media.ExifInterface
import android.net.Uri
import android.util.Base64
import org.json.JSONObject
import java.io.ByteArrayOutputStream
import kotlin.math.max
import kotlin.math.min

data class ImageAttachment(val base64: String, val kind: String = "image") {
    override fun toString() = "ImageAttachment(kind=$kind, data=<redacted>)"
    fun json() = JSONObject().put("kind", kind).put("mime_type", "image/jpeg").put("data_base64", base64)
}
data class AudioAttachment(val base64: String, val format: String) {
    override fun toString() = "AudioAttachment(format=$format, data=<redacted>)"
}

object CloudAttachment {
    fun image(context: Context, uri: Uri): ImageAttachment {
        val resolver = context.contentResolver
        val options = BitmapFactory.Options().apply { inJustDecodeBounds = true }
        resolver.openInputStream(uri).use { BitmapFactory.decodeStream(it, null, options) }
        require(options.outWidth > 0 && options.outHeight > 0) { "Не удалось открыть изображение." }
        var sample = 1
        while (max(options.outWidth, options.outHeight) / sample > 2000) sample *= 2
        options.inJustDecodeBounds = false; options.inSampleSize = sample; options.inPreferredConfig = Bitmap.Config.ARGB_8888
        val source = resolver.openInputStream(uri).use { BitmapFactory.decodeStream(it, null, options) }
            ?: throw IllegalArgumentException("Не удалось открыть изображение.")
        val orientation = runCatching { resolver.openInputStream(uri).use { ExifInterface(it!!).getAttributeInt(ExifInterface.TAG_ORIENTATION, ExifInterface.ORIENTATION_NORMAL) } }.getOrDefault(ExifInterface.ORIENTATION_NORMAL)
        val matrix = Matrix().apply {
            when (orientation) {
                ExifInterface.ORIENTATION_ROTATE_90 -> postRotate(90f)
                ExifInterface.ORIENTATION_ROTATE_180 -> postRotate(180f)
                ExifInterface.ORIENTATION_ROTATE_270 -> postRotate(270f)
                ExifInterface.ORIENTATION_FLIP_HORIZONTAL -> postScale(-1f, 1f)
                ExifInterface.ORIENTATION_FLIP_VERTICAL -> postScale(1f, -1f)
                ExifInterface.ORIENTATION_TRANSPOSE -> { postRotate(90f); postScale(-1f, 1f) }
                ExifInterface.ORIENTATION_TRANSVERSE -> { postRotate(270f); postScale(-1f, 1f) }
            }
        }
        val rotated = Bitmap.createBitmap(source, 0, 0, source.width, source.height, matrix, true)
        if (rotated !== source) source.recycle()
        val ratio = min(1f, 1600f / max(rotated.width, rotated.height))
        val normalized = Bitmap.createBitmap(max(1, (rotated.width * ratio).toInt()), max(1, (rotated.height * ratio).toInt()), Bitmap.Config.ARGB_8888)
        try {
            Canvas(normalized).apply {
                drawColor(Color.WHITE)
                drawBitmap(rotated, null, Rect(0, 0, normalized.width, normalized.height), Paint(Paint.FILTER_BITMAP_FLAG))
            }
            val bytes = ByteArrayOutputStream().use { output -> normalized.compress(Bitmap.CompressFormat.JPEG, 82, output); output.toByteArray() }
            require(bytes.size <= 2 * 1024 * 1024) { "Изображение слишком большое. Выбери снимок поменьше." }
            return ImageAttachment(Base64.encodeToString(bytes, Base64.NO_WRAP), if (resolver.getType(uri) == "image/gif") "sticker_frame" else "image")
        } finally { normalized.recycle(); rotated.recycle() }
    }

    fun audio(context: Context, uri: Uri): AudioAttachment {
        val bytes = context.contentResolver.openInputStream(uri).use { input ->
            require(input != null)
            val output = ByteArrayOutputStream()
            val buffer = ByteArray(8192)
            while (true) {
                val count = input.read(buffer)
                if (count < 0) break
                require(output.size() + count <= 8 * 1024 * 1024) { "Голосовой файл должен быть не больше 8 МБ." }
                output.write(buffer, 0, count)
            }
            output.toByteArray()
        }
        require(bytes.size >= 16) { "В голосовом файле нет аудиоданных." }
        val prefix = String(bytes, 0, min(12, bytes.size), Charsets.ISO_8859_1)
        val format = when {
            prefix.startsWith("OggS") -> "ogg"
            prefix.startsWith("RIFF") && prefix.substring(8, 12) == "WAVE" -> "wav"
            prefix.substring(4, 8) == "ftyp" -> "m4a"
            bytes[0] == 0x1a.toByte() && bytes[1] == 0x45.toByte() && bytes[2] == 0xdf.toByte() && bytes[3] == 0xa3.toByte() -> "webm"
            prefix.startsWith("ID3") || ((bytes[0].toInt() and 255) == 255 && (bytes[1].toInt() and 224) == 224) -> "mp3"
            else -> throw IllegalArgumentException("Выбери MP3, M4A, WAV, WebM или OGG/Opus.")
        }
        return AudioAttachment(Base64.encodeToString(bytes, Base64.NO_WRAP), format)
    }
}
