package com.thirteenth.codedating

import android.content.Context
import android.graphics.*
import android.net.Uri
import android.os.Handler
import android.os.Looper
import androidx.compose.runtime.*
import com.googlecode.tesseract.android.TessBaseAPI
import java.io.File
import java.util.concurrent.Executors
import java.util.concurrent.atomic.AtomicInteger
import kotlin.math.max
import kotlin.math.min

/** Ephemeral review data only. No screenshot, URI or projection token is retained. */
object ScreenInput {
    var draft by mutableStateOf(ConversationDraft())
    var busy by mutableStateOf(false); private set
    var status by mutableStateOf<String?>(null); private set
    var revision by mutableIntStateOf(0); private set
    private val generation = AtomicInteger()
    private val worker = Executors.newSingleThreadExecutor()
    private val main = Handler(Looper.getMainLooper())

    fun beginCapture() { busy = true; status = "Открой переписку. Захват одного кадра через 3 секунды." }
    fun error(message: String) { busy = false; status = message; revision++ }
    fun clear() { generation.incrementAndGet(); draft = ConversationDraft(); busy = false; status = null; revision++ }
    fun cancel() { generation.incrementAndGet(); busy = false; status = "Распознавание отменено. Можно повторить или вставить текст." }

    fun gallery(context: Context, uri: Uri) = process(context) { decode(context, uri) }
    fun captured(context: Context, image: Bitmap, complete: () -> Unit) = process(context, complete) { image }

    private fun process(context: Context, complete: () -> Unit = {}, source: () -> Bitmap) {
        val ticket = generation.incrementAndGet()
        busy = true; status = "Распознаю русский и английский текст на устройстве…"
        worker.execute {
            val result = runCatching {
                val bitmap = source()
                try {
                    if (ticket != generation.get()) ConversationDraft()
                    else LocalOcr.recognize(context.applicationContext, bitmap)
                } finally { bitmap.recycle() }
            }
            main.post {
                if (ticket == generation.get()) {
                    busy = false
                    result.fold(onSuccess = {
                        draft = it
                        status = if (it.messages.isEmpty()) "Текст не найден. Защищённый экран может быть пустым. Попробуй галерею или ручной ввод."
                            else "Проверь текст, имя, порядок и авторов. OCR может ошибаться; строки интерфейса можно удалить."
                    }, onFailure = { status = "Не удалось распознать изображение. Выбери другой снимок или вставь текст вручную." })
                    revision++
                }
                complete()
            }
        }
    }

    private fun decode(context: Context, uri: Uri): Bitmap {
        val options = BitmapFactory.Options().apply { inJustDecodeBounds = true }
        context.contentResolver.openInputStream(uri).use { BitmapFactory.decodeStream(it, null, options) }
        require(options.outWidth > 0 && options.outHeight > 0)
        var sample = 1
        while (max(options.outWidth, options.outHeight) / sample > 2400) sample *= 2
        options.inJustDecodeBounds = false; options.inSampleSize = sample; options.inPreferredConfig = Bitmap.Config.ARGB_8888
        return context.contentResolver.openInputStream(uri).use {
            BitmapFactory.decodeStream(it, null, options) ?: throw IllegalArgumentException("Unsupported image")
        }
    }
}

object LocalOcr {
    @Synchronized private fun models(context: Context): File {
        val root = File(context.noBackupFilesDir, "ocr")
        val data = File(root, "tessdata").apply { mkdirs() }
        mapOf("rus" to 3861738L, "eng" to 4113088L).forEach { (language, size) ->
            val file = File(data, "$language.traineddata")
            if (file.length() != size) {
                val temporary = File(data, "$language.tmp")
                context.assets.open("tessdata/$language.traineddata").use { input -> temporary.outputStream().use { output -> input.copyTo(output) } }
                check(temporary.length() == size && temporary.renameTo(file))
            }
        }
        return root
    }

    fun recognize(context: Context, original: Bitmap): ConversationDraft {
        val root = models(context)
        val image = prepare(original)
        val api = TessBaseAPI()
        try {
            check(api.init(root.absolutePath, "rus+eng", TessBaseAPI.OEM_LSTM_ONLY))
            api.setPageSegMode(TessBaseAPI.PageSegMode.PSM_SPARSE_TEXT)
            api.setImage(image)
            api.getUTF8Text() // Force recognition before obtaining the iterator.
            val lines = mutableListOf<OcrLine>()
            val iterator = api.resultIterator
            if (iterator != null) {
                try {
                    iterator.begin()
                    do {
                        val level = TessBaseAPI.PageIteratorLevel.RIL_TEXTLINE
                        val rect = iterator.getBoundingRect(level)
                        val text = iterator.getUTF8Text(level)?.trim().orEmpty()
                        if (text.isNotBlank()) lines += OcrLine(text, rect.left, rect.top, rect.right, rect.bottom, iterator.confidence(level).toInt())
                    } while (iterator.next(TessBaseAPI.PageIteratorLevel.RIL_TEXTLINE))
                } finally { iterator.delete() }
            }
            return DraftParser.fromLines(lines, image.width, image.height)
        } finally { api.recycle(); image.recycle() }
    }

    private fun prepare(source: Bitmap): Bitmap {
        val scale = min(1.5f, 2200f / max(source.width, source.height))
        val image = Bitmap.createBitmap(max(1, (source.width * scale).toInt()), max(1, (source.height * scale).toInt()), Bitmap.Config.ARGB_8888)
        var brightness = 0L; var samples = 0
        for (y in 0 until source.height step max(1, source.height / 24)) {
            for (x in 0 until source.width step max(1, source.width / 24)) {
                val pixel = source.getPixel(x, y)
                brightness += (Color.red(pixel) + Color.green(pixel) + Color.blue(pixel)) / 3; samples++
            }
        }
        val matrix = ColorMatrix().apply { setSaturation(0f) }
        if (brightness / max(1, samples) < 120) matrix.postConcat(ColorMatrix(floatArrayOf(
            -1f,0f,0f,0f,255f, 0f,-1f,0f,0f,255f, 0f,0f,-1f,0f,255f, 0f,0f,0f,1f,0f
        )))
        Canvas(image).drawBitmap(source, null, Rect(0, 0, image.width, image.height), Paint(Paint.FILTER_BITMAP_FLAG).apply { colorFilter = ColorMatrixColorFilter(matrix) })
        return image
    }
}

