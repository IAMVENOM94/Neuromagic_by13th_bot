package com.thirteenth.codedating

import android.app.AppOpsManager
import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.app.Service
import android.content.Intent
import android.Manifest
import android.content.pm.PackageManager
import android.content.pm.ServiceInfo
import android.content.res.Configuration
import android.graphics.Color
import android.graphics.PixelFormat
import android.graphics.Point
import android.graphics.Typeface
import android.graphics.drawable.GradientDrawable
import android.os.Build
import android.os.Handler
import android.os.IBinder
import android.os.Looper
import android.provider.Settings
import android.view.Gravity
import android.view.MotionEvent
import android.view.View
import android.view.ViewConfiguration
import android.view.WindowInsets
import android.view.WindowManager
import android.view.accessibility.AccessibilityEvent
import android.widget.LinearLayout
import android.widget.FrameLayout
import android.widget.TextView
import android.widget.Toast
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.setValue
import kotlin.math.hypot

class OverlayService : Service() {
    private lateinit var manager: WindowManager
    private val handler = Handler(Looper.getMainLooper())
    private val prefs by lazy { getSharedPreferences("13th_overlay_v1", MODE_PRIVATE) }
    private var bubble: View? = null
    private var menu: View? = null
    private var collapsed = false
    private var foreground = false
    private var longPress: Runnable? = null
    private val appOps by lazy { getSystemService(AppOpsManager::class.java) }
    private val permissionListener = AppOpsManager.OnOpChangedListener { op, pkg ->
        if (op == AppOpsManager.OPSTR_SYSTEM_ALERT_WINDOW && pkg == packageName) {
            handler.post { if (!Settings.canDrawOverlays(this)) stopSelf() }
        }
    }

    override fun onBind(intent: Intent?): IBinder? = null

    override fun onCreate() {
        super.onCreate()
        manager = getSystemService(WindowManager::class.java)
        getSystemService(NotificationManager::class.java).createNotificationChannel(
            NotificationChannel(CHANNEL, "Плавающая кнопка 13TH", NotificationManager.IMPORTANCE_LOW)
        )
        appOps.startWatchingMode(AppOpsManager.OPSTR_SYSTEM_ALERT_WINDOW, packageName, permissionListener)
    }

    override fun onStartCommand(intent: Intent?, flags: Int, startId: Int): Int {
        try {
            if (!foreground) {
                if (Build.VERSION.SDK_INT >= 34) {
                    startForeground(NOTIFICATION_ID, notification(), ServiceInfo.FOREGROUND_SERVICE_TYPE_SPECIAL_USE)
                } else startForeground(NOTIFICATION_ID, notification())
                foreground = true
                running = true
            }
            // Even if permission was revoked between the tap and delivery, fulfil
            // startForegroundService's contract before stopping the service.
            if (intent == null || intent.action == STOP || !Settings.canDrawOverlays(this)) {
                stopSelf()
                return START_NOT_STICKY
            }
            when (intent.action) {
                HIDE -> hideBubble()
                else -> if (bubble == null) showBubble()
            }
            refreshNotification()
        } catch (_: SecurityException) {
            stopSelf()
        } catch (_: WindowManager.BadTokenException) {
            stopSelf()
        }
        return START_NOT_STICKY
    }

    private fun dp(value: Int) = (value * resources.displayMetrics.density).toInt()
    private fun background(color: Int, radius: Int) = GradientDrawable().apply {
        setColor(color); cornerRadius = dp(radius).toFloat()
        setStroke(dp(1), Color.rgb(229, 37, 53))
    }

    @Suppress("DEPRECATION")
    private fun bounds(): OverlayBounds {
        val margin = dp(4)
        if (Build.VERSION.SDK_INT >= 30) {
            val metrics = manager.currentWindowMetrics
            val insets = metrics.windowInsets.getInsetsIgnoringVisibility(
                WindowInsets.Type.systemBars() or WindowInsets.Type.displayCutout()
            )
            return OverlayBounds(insets.left + margin, insets.top + margin,
                metrics.bounds.width() - insets.right - margin, metrics.bounds.height() - insets.bottom - margin)
        }
        val size = Point()
        manager.defaultDisplay.getSize(size)
        return OverlayBounds(margin, margin, size.x - margin, size.y - dp(24) - margin)
    }

    private fun params(width: Int, height: Int) = WindowManager.LayoutParams(
        dp(width), dp(height), WindowManager.LayoutParams.TYPE_APPLICATION_OVERLAY,
        WindowManager.LayoutParams.FLAG_NOT_FOCUSABLE or
            (if (Build.VERSION.SDK_INT >= 30) WindowManager.LayoutParams.FLAG_LAYOUT_IN_SCREEN else 0),
        PixelFormat.TRANSLUCENT
    ).apply {
        @Suppress("RtlHardcoded")
        gravity = Gravity.TOP or Gravity.LEFT
        if (Build.VERSION.SDK_INT >= 30) setFitInsetsTypes(0)
    }

    private fun showBubble() {
        if (!Settings.canDrawOverlays(this)) { stopSelf(); return }
        collapsed = prefs.getBoolean("collapsed", false)
        val size = if (collapsed) 48 else 52
        val layout = params(size, size)
        val (x, y) = bounds().restore(prefs.getFloat("x", 0.95f), prefs.getFloat("y", 0.5f), layout.width, layout.height)
        layout.x = x; layout.y = y
        val button = TextView(this).apply {
            text = if (collapsed) "·" else "✦"; textSize = 25f
            gravity = Gravity.CENTER; setTextColor(Color.WHITE); typeface = Typeface.DEFAULT_BOLD
            background = background(Color.rgb(28, 28, 34), 60)
            contentDescription = BUBBLE_DESCRIPTION; elevation = dp(4).toFloat()
            isClickable = true; isLongClickable = true
            setOnClickListener { toggleMenu() }
            setOnLongClickListener { openAnalysis(); true }
        }
        // A stable container keeps the actionable child accessible when an old
        // Android WindowManager moves the overlay to an edge of the display.
        val window = FrameLayout(this).apply {
            importantForAccessibility = View.IMPORTANT_FOR_ACCESSIBILITY_NO
            addView(button, FrameLayout.LayoutParams(-1, -1))
        }
        var downX = 0f; var downY = 0f; var initialX = 0; var initialY = 0
        var moved = false; var held = false
        button.setOnTouchListener { _, event ->
            when (event.actionMasked) {
                MotionEvent.ACTION_DOWN -> {
                    downX = event.rawX; downY = event.rawY; initialX = layout.x; initialY = layout.y
                    moved = false; held = false; cancelLongPress()
                    longPress = Runnable { held = true; button.performLongClick() }.also {
                        handler.postDelayed(it, ViewConfiguration.getLongPressTimeout().toLong())
                    }
                    true
                }
                MotionEvent.ACTION_MOVE -> {
                    val dx = event.rawX - downX; val dy = event.rawY - downY
                    if (!moved && hypot(dx, dy) > ViewConfiguration.get(this).scaledTouchSlop) {
                        moved = true; cancelLongPress(); removeMenu()
                    }
                    if (moved && !held) {
                        val position = bounds().clamp((initialX + dx).toInt(), (initialY + dy).toInt(), layout.width, layout.height)
                        layout.x = position.first; layout.y = position.second
                        updateBubble(window, layout)
                    }
                    true
                }
                MotionEvent.ACTION_UP -> {
                    cancelLongPress()
                    if (moved) {
                        savePosition(layout)
                        button.sendAccessibilityEvent(AccessibilityEvent.TYPE_WINDOW_CONTENT_CHANGED)
                        refreshLegacyWindow(window, layout)
                    } else if (!held) button.performClick()
                    true
                }
                MotionEvent.ACTION_CANCEL -> {
                    cancelLongPress(); savePosition(layout)
                    if (moved) refreshLegacyWindow(window, layout)
                    true
                }
                else -> false
            }
        }
        manager.addView(window, layout); bubble = window; visible = true
    }

    private fun updateBubble(button: View, layout: WindowManager.LayoutParams) {
        try { manager.updateViewLayout(button, layout) }
        catch (_: IllegalArgumentException) { stopSelf() }
        catch (_: SecurityException) { stopSelf() }
    }

    private fun refreshLegacyWindow(window: View, layout: WindowManager.LayoutParams) {
        if (Build.VERSION.SDK_INT >= 30) return
        // API 26 CI loses the moved window from the accessibility tree even
        // though its surface is visible. Publish a fresh ViewRoot after input
        // dispatch; newer Android versions keep their existing window.
        handler.post {
            if (bubble !== window || !window.isAttachedToWindow) return@post
            try {
                manager.removeViewImmediate(window)
                layout.token = null
                manager.addView(window, layout)
                window.sendAccessibilityEvent(AccessibilityEvent.TYPE_WINDOW_STATE_CHANGED)
            } catch (_: IllegalArgumentException) {
                stopSelf()
            } catch (_: SecurityException) {
                stopSelf()
            } catch (_: WindowManager.BadTokenException) {
                stopSelf()
            }
        }
    }

    private fun savePosition(layout: WindowManager.LayoutParams) {
        val (x, y) = bounds().fractions(layout.x, layout.y, layout.width, layout.height)
        prefs.edit().putFloat("x", x).putFloat("y", y).apply()
    }

    private fun toggleMenu() {
        if (menu != null) { removeMenu(); return }
        val button = bubble ?: return
        val anchor = button.layoutParams as WindowManager.LayoutParams
        val actions = LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL; background = background(Color.rgb(28, 28, 34), 16)
            setPadding(dp(8), dp(8), dp(8), dp(8))
        }
        fun action(label: String, click: () -> Unit) {
            actions.addView(TextView(this).apply {
                text = label; textSize = 15f; gravity = Gravity.CENTER_VERTICAL
                setTextColor(Color.WHITE); setPadding(dp(12), 0, dp(12), 0)
                isClickable = true; isFocusable = true
                setOnClickListener { removeMenu(); click() }
            }, LinearLayout.LayoutParams(-1, dp(48)))
        }
        action("Открыть анализ") { openAnalysis() }
        action(if (collapsed) "Развернуть" else "Свернуть") {
            savePosition(anchor); prefs.edit().putBoolean("collapsed", !collapsed).apply()
            hideBubble(); showBubble(); refreshNotification()
        }
        action("Скрыть кнопку") { hideBubble(); refreshNotification() }
        action("Отключить 13TH") { stopSelf() }
        action("Закрыть меню") { }
        val layout = params(220, 256)
        val position = bounds().clamp(anchor.x - layout.width, anchor.y, layout.width, layout.height)
        layout.x = position.first; layout.y = position.second
        try { manager.addView(actions, layout); menu = actions }
        catch (_: WindowManager.BadTokenException) { stopSelf() }
        catch (_: SecurityException) { stopSelf() }
    }

    /** Only a direct tap/hold on the visible overlay opens an activity. */
    private fun openAnalysis() {
        removeMenu()
        if (!Settings.canDrawOverlays(this)) { stopSelf(); return }
        try {
            startActivity(Intent(this, MainActivity::class.java).apply {
                addFlags(Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_SINGLE_TOP or Intent.FLAG_ACTIVITY_CLEAR_TOP)
                putExtra("open_reply", true)
            })
        } catch (_: RuntimeException) {
            Toast.makeText(this, "Открой анализ через уведомление 13TH", Toast.LENGTH_LONG).show()
        }
    }

    private fun serviceAction(action: String): PendingIntent = PendingIntent.getService(
        this, if (action == SHOW) 1 else 2, Intent(this, OverlayService::class.java).setAction(action),
        PendingIntent.FLAG_IMMUTABLE or PendingIntent.FLAG_UPDATE_CURRENT
    )

    private fun notification(): Notification {
        val open = PendingIntent.getActivity(this, 0, Intent(this, MainActivity::class.java).apply {
            putExtra("open_reply", true); addFlags(Intent.FLAG_ACTIVITY_SINGLE_TOP or Intent.FLAG_ACTIVITY_CLEAR_TOP)
        }, PendingIntent.FLAG_IMMUTABLE or PendingIntent.FLAG_UPDATE_CURRENT)
        return Notification.Builder(this, CHANNEL)
            .setSmallIcon(R.drawable.ic_thirteenth).setContentTitle("13TH · Плавающая кнопка")
            .setContentText(if (bubble == null) "Кнопка скрыта. Нажми «Показать»." else "Удерживай ✦, чтобы открыть анализ")
            .setContentIntent(open).setOngoing(true).setOnlyAlertOnce(true)
            .addAction(Notification.Action.Builder(null, if (bubble == null) "Показать" else "Скрыть", serviceAction(if (bubble == null) SHOW else HIDE)).build())
            .addAction(Notification.Action.Builder(null, "Отключить", serviceAction(STOP)).build()).build()
    }

    private fun refreshNotification() {
        if (Build.VERSION.SDK_INT >= 33 && checkSelfPermission(Manifest.permission.POST_NOTIFICATIONS) != PackageManager.PERMISSION_GRANTED) return
        if (foreground) getSystemService(NotificationManager::class.java).notify(NOTIFICATION_ID, notification())
    }
    private fun cancelLongPress() { longPress?.let(handler::removeCallbacks); longPress = null }
    private fun removeView(view: View?) {
        if (view != null) try { manager.removeView(view) } catch (_: IllegalArgumentException) { }
    }
    private fun removeMenu() { removeView(menu); menu = null }
    private fun hideBubble() {
        cancelLongPress(); removeMenu()
        bubble?.let { savePosition(it.layoutParams as WindowManager.LayoutParams) }
        removeView(bubble); bubble = null; visible = false
    }

    override fun onConfigurationChanged(newConfig: Configuration) {
        super.onConfigurationChanged(newConfig); cancelLongPress(); removeMenu()
        bubble?.let { button ->
            val layout = button.layoutParams as WindowManager.LayoutParams
            val position = bounds().restore(prefs.getFloat("x", 0.95f), prefs.getFloat("y", 0.5f), layout.width, layout.height)
            layout.x = position.first; layout.y = position.second; updateBubble(button, layout)
            refreshLegacyWindow(button, layout)
        }
    }

    override fun onDestroy() {
        hideBubble(); appOps.stopWatchingMode(permissionListener); handler.removeCallbacksAndMessages(null)
        stopForeground(STOP_FOREGROUND_REMOVE)
        foreground = false; running = false; visible = false
        super.onDestroy()
    }

    companion object {
        const val SHOW = "com.thirteenth.codedating.overlay.SHOW"
        const val HIDE = "com.thirteenth.codedating.overlay.HIDE"
        const val STOP = "com.thirteenth.codedating.overlay.STOP"
        const val BUBBLE_DESCRIPTION = "13TH — быстрые действия; удерживай для анализа"
        private const val CHANNEL = "13th_overlay"
        private const val NOTIFICATION_ID = 13
        var running by mutableStateOf(false)
            private set
        var visible by mutableStateOf(false)
            private set
    }
}
