package com.thirteenth.codedating

import android.app.Activity
import android.graphics.*
import android.os.Bundle
import android.view.View
import android.view.WindowManager

/** Deterministic offline screen for device QA; absent from release builds. */
class CaptureFixtureActivity : Activity() {
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        if (intent.getBooleanExtra("secure", false)) window.addFlags(WindowManager.LayoutParams.FLAG_SECURE)
        setContentView(object : View(this) {
            override fun onDraw(canvas: Canvas) {
                canvas.drawColor(Color.WHITE)
                val paint = Paint(Paint.ANTI_ALIAS_FLAG).apply { color = Color.BLACK; textSize = width / 23f }
                canvas.drawText("Мария", width * .35f, height * .12f, paint)
                canvas.drawText("Привет! Как дела?", width * .04f, height * .32f, paint)
                canvas.drawText("Hello Maria", width * .61f, height * .52f, paint)
            }
        })
    }
}
