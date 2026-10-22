package com.thirteenth.codedating

import android.app.Service
import android.content.Intent
import android.graphics.Color
import android.graphics.PixelFormat
import android.graphics.Typeface
import android.graphics.drawable.GradientDrawable
import android.os.Build
import android.os.IBinder
import android.provider.Settings
import android.view.Gravity
import android.view.MotionEvent
import android.view.View
import android.view.WindowManager
import android.widget.TextView
import kotlin.math.abs

class OverlayService : Service() {
    private lateinit var manager: WindowManager
    private var bubble: View? = null
    private var menu: View? = null

    override fun onBind(intent: Intent?): IBinder? = null

    override fun onCreate() {
        super.onCreate()
        if (!Settings.canDrawOverlays(this)) { stopSelf(); return }
        manager = getSystemService(WINDOW_SERVICE) as WindowManager
        showBubble()
    }

    private fun dp(value: Int) = (value * resources.displayMetrics.density).toInt()

    private fun background(color: Int, radius: Int): GradientDrawable =
        GradientDrawable().apply { setColor(color); cornerRadius = dp(radius).toFloat() }

    private fun params(width: Int, height: Int) = WindowManager.LayoutParams(
        dp(width), dp(height),
        if (Build.VERSION.SDK_INT >= 26) WindowManager.LayoutParams.TYPE_APPLICATION_OVERLAY
        else WindowManager.LayoutParams.TYPE_PHONE,
        WindowManager.LayoutParams.FLAG_NOT_FOCUSABLE or WindowManager.LayoutParams.FLAG_LAYOUT_IN_SCREEN,
        PixelFormat.TRANSLUCENT
    ).apply { gravity = Gravity.TOP or Gravity.START; x = dp(12); y = dp(180) }

    private fun showBubble() {
        val button = TextView(this).apply {
            text = "✦"
            textSize = 24f
            gravity = Gravity.CENTER
            setTextColor(Color.WHITE)
            typeface = Typeface.DEFAULT_BOLD
            background = GradientDrawable().apply { setColor(Color.rgb(28, 28, 34)); cornerRadius = dp(60).toFloat(); setStroke(dp(2), Color.rgb(229, 37, 53)) }
            contentDescription = "13TH — открыть быстрые действия"
            elevation = dp(6).toFloat()
        }
        val bounds = manager.currentWindowMetrics.bounds
        val layout = params(56, 56).apply { x = (bounds.width() - dp(68)).coerceAtLeast(0); y = (bounds.height() / 2 - dp(28)).coerceAtLeast(0) }
        var downX = 0f
        var downY = 0f
        var initialX = 0
        var initialY = 0
        var moved = false
        button.setOnTouchListener { _, event ->
            when (event.actionMasked) {
                MotionEvent.ACTION_DOWN -> {
                    downX = event.rawX; downY = event.rawY
                    initialX = layout.x; initialY = layout.y
                    moved = false
                    true
                }
                MotionEvent.ACTION_MOVE -> {
                    val dx = event.rawX - downX
                    val dy = event.rawY - downY
                    if (abs(dx) > dp(6) || abs(dy) > dp(6)) moved = true
                    if (moved) {
                        layout.x = (initialX + dx).toInt().coerceIn(0, (manager.currentWindowMetrics.bounds.width() - dp(56)).coerceAtLeast(0))
                        layout.y = (initialY + dy).toInt().coerceIn(0, (manager.currentWindowMetrics.bounds.height() - dp(56)).coerceAtLeast(0))
                        manager.updateViewLayout(button, layout)
                    }
                    true
                }
                MotionEvent.ACTION_UP -> {
                    if (!moved) toggleMenu(layout.x, layout.y)
                    true
                }
                else -> false
            }
        }
        manager.addView(button, layout)
        bubble = button
    }

    private fun toggleMenu(x: Int, y: Int) {
        if (menu != null) { removeMenu(); return }
        val action = TextView(this).apply {
            text = "13TH  ·  Открыть анализ\n\nСкрыть кнопку"
            textSize = 16f
            setTextColor(Color.WHITE)
            gravity = Gravity.CENTER
            background = background(Color.rgb(28, 28, 34), 16)
            setOnTouchListener(object : View.OnTouchListener {
                override fun onTouch(v: View, event: MotionEvent): Boolean {
                    if (event.actionMasked != MotionEvent.ACTION_UP) return true
                    val target = event.y < v.height / 2
                    removeMenu()
                    if (target) {
                        val intent = Intent(this@OverlayService, MainActivity::class.java).apply {
                            addFlags(Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_SINGLE_TOP)
                            putExtra("open_reply", true)
                        }
                        startActivity(intent)
                    } else stopSelf()
                    return true
                }
            })
        }
        val layout = params(210, 110).apply {
            val bounds = manager.currentWindowMetrics.bounds
            this.x = (x - dp(220)).coerceIn(0, (bounds.width() - dp(210)).coerceAtLeast(0))
            this.y = y.coerceIn(0, (bounds.height() - dp(110)).coerceAtLeast(0))
        }
        manager.addView(action, layout)
        menu = action
    }

    private fun removeMenu() {
        menu?.let { manager.removeView(it) }
        menu = null
    }

    override fun onDestroy() {
        removeMenu()
        bubble?.let { manager.removeView(it) }
        bubble = null
        super.onDestroy()
    }
}
