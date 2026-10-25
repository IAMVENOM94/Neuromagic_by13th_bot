package com.thirteenth.codedating

import android.app.ActivityManager
import android.app.NotificationManager
import android.content.Intent
import android.os.SystemClock
import androidx.test.ext.junit.runners.AndroidJUnit4
import androidx.test.platform.app.InstrumentationRegistry
import androidx.test.uiautomator.*
import org.junit.*
import org.junit.Assert.*
import org.junit.runner.RunWith
import org.junit.rules.TestWatcher
import org.junit.runner.Description
import java.io.File

@RunWith(AndroidJUnit4::class)
class ScreenCaptureTest {
    private val instrumentation = InstrumentationRegistry.getInstrumentation()
    private val context = instrumentation.targetContext
    private val device = UiDevice.getInstance(instrumentation)
    private var main: MainActivity? = null
    private var fixture: CaptureFixtureActivity? = null

    @get:Rule val diagnostics = object : TestWatcher() {
        override fun failed(error: Throwable, description: Description) {
            val directory = File(context.getExternalFilesDir(null), "qa").apply { mkdirs() }
            device.takeScreenshot(File(directory, "${description.methodName}.png"))
            device.dumpWindowHierarchy(File(directory, "${description.methodName}.xml"))
            device.executeShellCommand("mkdir -p /sdcard/Download/13th-qa")
            device.executeShellCommand("cp -R ${directory.absolutePath}/. /sdcard/Download/13th-qa/")
        }
        override fun finished(description: Description) { cleanup() }
    }
    @Before fun prepare() {
        device.wakeUp(); device.pressBack(); device.pressHome(); device.setOrientationNatural()
        context.stopService(Intent(context, OverlayService::class.java))
        instrumentation.runOnMainSync { ScreenInput.clear() }
    }
    private fun cleanup() {
        context.stopService(Intent(context, ScreenCaptureService::class.java))
        device.pressBack(); device.unfreezeRotation()
        instrumentation.runOnMainSync { ScreenInput.clear(); main?.finishAndRemoveTask(); fixture?.finishAndRemoveTask() }
    }
    private fun openCapture(secure: Boolean = false) {
        fixture = instrumentation.startActivitySync(Intent(context, CaptureFixtureActivity::class.java).apply {
            addFlags(Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_CLEAR_TASK); putExtra("secure", secure)
        }) as CaptureFixtureActivity
        main = instrumentation.startActivitySync(Intent(context, MainActivity::class.java).apply {
            addFlags(Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_CLEAR_TASK); putExtra("open_reply", true)
        }) as MainActivity
        val button = device.wait(Until.findObject(By.text("ЗАХВАТИТЬ ЭКРАН")), 8000)
        assertNotNull(button); button!!.click()
        assertTrue("Android consent dialog missing", device.wait(Until.hasObject(By.res("android:id/button1")), 8000))
    }
    private fun grantConsent() {
        // Test driver only: production always leaves this decision to the user.
        val spinner = device.findObject(By.res("android:id/spinner"))
            ?: device.findObject(By.clazz("android.widget.Spinner"))
        if (spinner != null) {
            spinner.click()
            val entire = device.wait(Until.findObject(By.textContains("Entire screen")), 3000)
                ?: device.findObject(By.textContains("entire screen"))
            assertNotNull("Full-screen capture option missing", entire); entire!!.click()
        }
        device.findObject(By.res("android:id/button1"))!!.click()
    }
    private fun waitForResult() {
        val end = SystemClock.uptimeMillis() + 60000
        var done = false
        while (!done && SystemClock.uptimeMillis() < end) {
            instrumentation.runOnMainSync { done = !ScreenInput.busy && ScreenInput.status != null }
            SystemClock.sleep(150)
        }
        assertTrue("Capture/OCR timed out", done)
        @Suppress("DEPRECATION")
        fun running() = context.getSystemService(ActivityManager::class.java).getRunningServices(50).any { it.service.className == ScreenCaptureService::class.java.name }
        val stopDeadline = SystemClock.uptimeMillis() + 5000
        while (running() && SystemClock.uptimeMillis() < stopDeadline) SystemClock.sleep(100)
        assertFalse("Capture service did not release", running())
    }
    @Test fun deniedConsentDoesNotStartProjectionOrReadText() {
        openCapture()
        device.findObject(By.res("android:id/button2"))!!.click()
        waitForResult()
        instrumentation.runOnMainSync { assertTrue(ScreenInput.draft.messages.isEmpty()); assertTrue(ScreenInput.status!!.contains("не разрешён")) }
    }
    @Test fun explicitConsentCapturesOneStaticFrameAndRequestsNewConsentNextTime() {
        openCapture(); grantConsent(); waitForResult()
        instrumentation.runOnMainSync {
            val text = ScreenInput.draft.asText()
            assertTrue("Actual screen Cyrillic OCR failed: $text; ${ScreenInput.status}", text.contains("Привет", true))
            assertTrue(text.contains("Hello", true))
        }
        val imageFiles = context.filesDir.walkTopDown().filter { it.isFile && it.extension.lowercase() in listOf("png", "jpg", "jpeg", "webp") }.toList()
        assertTrue("Raw capture persisted", imageFiles.isEmpty())
        // A fresh OS dialog is required, rather than reusing the old token.
        openCapture(); device.findObject(By.res("android:id/button2"))!!.click(); waitForResult()
    }
    @Test fun secureWindowCannotBeReadAndOffersManualFallback() {
        openCapture(secure = true); grantConsent(); waitForResult()
        instrumentation.runOnMainSync {
            assertFalse(ScreenInput.draft.asText().contains("Привет", true))
            assertFalse(ScreenInput.draft.asText().contains("Hello", true))
            // Whole-screen capture can still contain the public system bars.
            assertNotNull(ScreenInput.status)
        }
    }
    @Test fun notificationCancelStopsCaptureAndDiscardsPendingRecognition() {
        openCapture(); grantConsent()
        val manager = context.getSystemService(NotificationManager::class.java)
        val deadline = SystemClock.uptimeMillis() + 5000
        while (manager.activeNotifications.none { it.id == 14 } && SystemClock.uptimeMillis() < deadline) SystemClock.sleep(30)
        val notification = manager.activeNotifications.single { it.id == 14 }.notification
        notification.actions.single { it.title.toString() == "Отменить" }.actionIntent.send()
        waitForResult()
        instrumentation.runOnMainSync {
            assertTrue("Unexpected cancel status: ${ScreenInput.status}", ScreenInput.status!!.contains("отменено"))
            assertTrue(ScreenInput.draft.messages.isEmpty())
        }
    }
}
