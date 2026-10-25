package com.thirteenth.codedating

import android.app.*
import android.content.Intent
import android.content.pm.ServiceInfo
import android.graphics.Bitmap
import android.graphics.PixelFormat
import android.hardware.display.DisplayManager
import android.hardware.display.VirtualDisplay
import android.media.ImageReader
import android.media.Image
import android.media.projection.MediaProjection
import android.media.projection.MediaProjectionManager
import android.os.*
import android.util.DisplayMetrics
import android.view.WindowManager
import kotlin.math.max
import kotlin.math.min

/** One consent, one virtual display, one in-memory frame. Never restarted. */
class ScreenCaptureService : Service() {
    private val handler = Handler(Looper.getMainLooper())
    private var projection: MediaProjection? = null
    private var display: VirtualDisplay? = null
    private var reader: ImageReader? = null
    private var pendingFrame: Image? = null
    private var captured = false
    private var destroyed = false
    private val callback = object : MediaProjection.Callback() {
        override fun onStop() {
            if (projection == null || destroyed) return
            releaseProjection()
            if (!captured) { ScreenInput.error("Доступ к экрану завершён. Повтори захват или вставь текст."); stopSelf() }
        }
    }
    override fun onBind(intent: Intent?): IBinder? = null

    override fun onStartCommand(intent: Intent?, flags: Int, startId: Int): Int {
        if (intent?.action == STOP) { ScreenInput.cancel(); stopSelf(); return START_NOT_STICKY }
        if (projection != null || captured) return START_NOT_STICKY
        try {
            val manager = getSystemService(NotificationManager::class.java)
            manager.createNotificationChannel(NotificationChannel(CHANNEL, "Одноразовый захват экрана", NotificationManager.IMPORTANCE_LOW))
            val stop = PendingIntent.getService(this, 20, Intent(this, ScreenCaptureService::class.java).setAction(STOP), PendingIntent.FLAG_IMMUTABLE)
            val notification = Notification.Builder(this, CHANNEL).setSmallIcon(R.drawable.ic_thirteenth)
                .setContentTitle("13TH · Один кадр через 3 секунды")
                .setContentText("Открой переписку. Изображение не сохраняется.").setOngoing(true)
                .addAction(Notification.Action.Builder(null, "Отменить", stop).build()).build()
            if (Build.VERSION.SDK_INT >= 29) startForeground(ID, notification, ServiceInfo.FOREGROUND_SERVICE_TYPE_MEDIA_PROJECTION)
            else startForeground(ID, notification)
            @Suppress("DEPRECATION")
            val consent = if (Build.VERSION.SDK_INT >= 33) intent?.getParcelableExtra("consent", Intent::class.java)
                else intent?.getParcelableExtra<Intent>("consent")
            require(consent != null && intent?.getIntExtra("result", Activity.RESULT_CANCELED) == Activity.RESULT_OK)
            ScreenInput.beginCapture()
            projection = getSystemService(MediaProjectionManager::class.java).getMediaProjection(Activity.RESULT_OK, consent)
            projection!!.registerCallback(callback, handler)
            val window = getSystemService(WindowManager::class.java)
            @Suppress("DEPRECATION")
            val metrics = DisplayMetrics().also { window.defaultDisplay.getRealMetrics(it) }
            val bounds = if (Build.VERSION.SDK_INT >= 30) window.maximumWindowMetrics.bounds else android.graphics.Rect(0, 0, metrics.widthPixels, metrics.heightPixels)
            val ratio = min(1f, 2200f / max(bounds.width(), bounds.height()))
            val width = max(1, (bounds.width() * ratio).toInt()); val height = max(1, (bounds.height() * ratio).toInt())
            val readyAt = SystemClock.uptimeMillis() + 3000
            reader = ImageReader.newInstance(width, height, PixelFormat.RGBA_8888, 3).also { source ->
                val receive = ImageReader.OnImageAvailableListener { images ->
                    if (captured || destroyed) return@OnImageAvailableListener
                    try {
                        images.acquireLatestImage()?.let { newest -> pendingFrame?.close(); pendingFrame = newest }
                        if (SystemClock.uptimeMillis() < readyAt) return@OnImageAvailableListener
                        val frame = pendingFrame ?: return@OnImageAvailableListener
                        pendingFrame = null
                        frame.use {
                            val plane = frame.planes[0]
                            val paddedWidth = plane.rowStride / plane.pixelStride
                            val padded = Bitmap.createBitmap(paddedWidth, frame.height, Bitmap.Config.ARGB_8888)
                            val image = try {
                                padded.copyPixelsFromBuffer(plane.buffer)
                                Bitmap.createBitmap(padded, 0, 0, frame.width, frame.height)
                            } catch (error: RuntimeException) { padded.recycle(); throw error }
                            if (image !== padded) padded.recycle()
                            captured = true
                            // Post release until Image.close() has returned.
                            handler.post {
                                releaseProjection(); handler.removeCallbacksAndMessages(null)
                                ScreenInput.captured(this, image) { if (!destroyed) { resultNotification(); stopSelf() } }
                            }
                        }
                    } catch (_: RuntimeException) {
                        ScreenInput.error("Не удалось прочитать кадр. Попробуй галерею или ручной ввод."); stopSelf()
                    }
                }
                source.setOnImageAvailableListener(receive, handler)
                // Static screens may produce no further frame notifications.
                // Drain changes during the countdown, retaining just the newest
                // frame so an unchanged screen can still be consumed at 3 s.
                handler.postDelayed({ if (!captured && reader === source) receive.onImageAvailable(source) }, 3000)
            }
            display = projection!!.createVirtualDisplay("13TH one frame", width, height, metrics.densityDpi,
                DisplayManager.VIRTUAL_DISPLAY_FLAG_AUTO_MIRROR, reader!!.surface, null, handler)
            handler.postDelayed({
                if (!captured) { ScreenInput.error("Кадр не получен. Экран может быть защищён. Попробуй галерею или ручной ввод."); stopSelf() }
            }, 15000)
        } catch (_: RuntimeException) {
            ScreenInput.error("Android не разрешил захват. Запроси доступ снова или выбери снимок из галереи.")
            stopSelf()
        }
        return START_NOT_STICKY
    }

    private fun resultNotification() {
        val open = PendingIntent.getActivity(this, 21, Intent(this, MainActivity::class.java).apply {
            putExtra("open_reply", true); addFlags(Intent.FLAG_ACTIVITY_SINGLE_TOP or Intent.FLAG_ACTIVITY_CLEAR_TOP)
        }, PendingIntent.FLAG_IMMUTABLE or PendingIntent.FLAG_UPDATE_CURRENT)
        val notification = Notification.Builder(this, CHANNEL).setSmallIcon(R.drawable.ic_thirteenth)
            .setContentTitle("13TH · Проверь распознанный диалог")
            .setContentText("Нажми, чтобы исправить текст и авторов сообщений.").setContentIntent(open).setAutoCancel(true).build()
        if (Build.VERSION.SDK_INT < 33 || checkSelfPermission(android.Manifest.permission.POST_NOTIFICATIONS) == android.content.pm.PackageManager.PERMISSION_GRANTED) {
            getSystemService(NotificationManager::class.java).notify(RESULT_ID, notification)
        }
    }

    private fun releaseProjection() {
        val current = projection; projection = null
        current?.unregisterCallback(callback)
        display?.release(); display = null
        pendingFrame?.close(); pendingFrame = null
        reader?.close(); reader = null
        current?.stop()
    }
    override fun onDestroy() {
        destroyed = true
        handler.removeCallbacksAndMessages(null); releaseProjection()
        if (!captured && ScreenInput.busy) ScreenInput.error("Захват отменён. Исходное изображение не сохранено.")
        stopForeground(STOP_FOREGROUND_REMOVE); super.onDestroy()
    }
    companion object {
        private const val CHANNEL = "13th_capture"
        private const val ID = 14
        private const val RESULT_ID = 15
        private const val STOP = "com.thirteenth.codedating.capture.STOP"
    }
}
