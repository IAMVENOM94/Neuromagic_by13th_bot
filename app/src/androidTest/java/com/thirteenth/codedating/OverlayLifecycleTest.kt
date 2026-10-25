package com.thirteenth.codedating

import android.content.Intent
import android.app.NotificationManager
import android.os.Build
import android.os.SystemClock
import androidx.test.ext.junit.runners.AndroidJUnit4
import androidx.test.platform.app.InstrumentationRegistry
import androidx.test.uiautomator.By
import androidx.test.uiautomator.UiDevice
import androidx.test.uiautomator.UiObject2
import androidx.test.uiautomator.Until
import android.util.Log
import android.view.accessibility.AccessibilityNodeInfo
import org.junit.After
import org.junit.Assert.*
import org.junit.Before
import org.junit.Test
import org.junit.Rule
import org.junit.rules.TestWatcher
import org.junit.runner.Description
import org.junit.runner.RunWith
import java.io.File

@RunWith(AndroidJUnit4::class)
class OverlayLifecycleTest {
    private val instrumentation = InstrumentationRegistry.getInstrumentation()
    private val context = instrumentation.targetContext
    private val device = UiDevice.getInstance(instrumentation)
    private val pkg = context.packageName
    private var activity: MainActivity? = null
    private val bubbleSelector = By.desc(OverlayService.BUBBLE_DESCRIPTION)

    @get:Rule val diagnostics = object : TestWatcher() {
        override fun failed(error: Throwable, description: Description) {
            val directory = File(context.getExternalFilesDir(null), "qa").apply { mkdirs() }
            runCatching { device.takeScreenshot(File(directory, "${description.methodName}.png")) }
            runCatching { device.dumpWindowHierarchy(File(directory, "${description.methodName}.xml")) }
            runCatching { File(directory, "${description.methodName}-windows.txt").writeText(device.executeShellCommand("dumpsys window windows")) }
            preserveDiagnostics(directory)
        }
        override fun finished(description: Description) { cleanup() }
    }

    @Before fun prepare() {
        device.wakeUp()
        device.pressBack()
        device.pressHome()
        device.waitForIdle()
        context.stopService(Intent(context, OverlayService::class.java))
        device.executeShellCommand("appops set $pkg SYSTEM_ALERT_WINDOW allow")
        if (Build.VERSION.SDK_INT >= 33) device.executeShellCommand("pm grant $pkg android.permission.POST_NOTIFICATIONS")
        device.setOrientationNatural()
        launchActivity()
    }

    private fun cleanup() {
        context.stopService(Intent(context, OverlayService::class.java))
        device.executeShellCommand("appops set $pkg SYSTEM_ALERT_WINDOW allow")
        device.unfreezeRotation()
        instrumentation.runOnMainSync { activity?.finishAndRemoveTask() }
        instrumentation.waitForIdleSync()
    }

    private fun launchActivity() {
        activity = instrumentation.startActivitySync(Intent(context, MainActivity::class.java).apply {
            addFlags(Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_CLEAR_TASK)
        }) as MainActivity
        assertTrue("Main screen did not appear", device.wait(Until.hasObject(By.text("УВЕРЕННЕЕ В ДИАЛОГЕ")), 8000))
    }

    private fun start() {
        instrumentation.runOnMainSync { activity!!.startOverlay() }
        bubble()
    }

    private fun bubble(): UiObject2 {
        val result = device.wait(Until.findObject(bubbleSelector), 8000)
        if (result != null) return result
        val directory = File(context.getExternalFilesDir(null), "qa").apply { mkdirs() }
        device.takeScreenshot(File(directory, "missing-overlay.png"))
        device.dumpWindowHierarchy(File(directory, "missing-overlay.xml"))
        File(directory, "missing-overlay-windows.txt").writeText(
            "running=${OverlayService.running}, visible=${OverlayService.visible}\n" +
                device.executeShellCommand("dumpsys window windows")
        )
        Log.e("13TH-QA", "Missing overlay: running=${OverlayService.running}, visible=${OverlayService.visible}")
        File(directory, "missing-overlay.xml").readText().chunked(3000).forEach { Log.e("13TH-QA", it) }
        preserveDiagnostics(directory)
        throw AssertionError("Overlay did not appear")
    }

    private fun preserveDiagnostics(directory: File) {
        // UTP may uninstall the target after the test run. Keep CI diagnostics until adb pulls them.
        device.executeShellCommand("mkdir -p /sdcard/Download/13th-qa")
        device.executeShellCommand("cp -R ${directory.absolutePath}/. /sdcard/Download/13th-qa/")
    }

    private fun clickMenu(label: String) {
        bubble().click()
        val item = device.wait(Until.findObject(By.text(label)), 5000)
            ?: throw AssertionError("Missing overlay action: $label")
        item.click()
    }

    private fun awaitState(condition: () -> Boolean) {
        val deadline = SystemClock.uptimeMillis() + 5000
        while (!condition() && SystemClock.uptimeMillis() < deadline) SystemClock.sleep(50)
        assertTrue("Service state did not settle", condition())
    }

    @Test fun menuWorksAboveLauncherAndCanDisableService() {
        start(); device.pressHome()
        assertTrue(device.wait(Until.hasObject(bubbleSelector), 5000))
        assertTrue(OverlayService.running)
        clickMenu("Свернуть")
        assertEquals("·", bubble().text)
        clickMenu("Развернуть")
        assertEquals("✦", bubble().text)
        clickMenu("Отключить 13TH")
        assertTrue(device.wait(Until.gone(bubbleSelector), 5000))
        awaitState { !OverlayService.running }
    }

    @Test fun hidingCanBeRestoredFromNotification() {
        start(); device.pressHome(); clickMenu("Скрыть кнопку")
        assertTrue(device.wait(Until.gone(bubbleSelector), 5000))
        assertTrue(OverlayService.running)
        val manager = context.getSystemService(NotificationManager::class.java)
        awaitState { manager.activeNotifications.any { entry ->
            entry.id == 13 && entry.notification.actions?.any { it.title.toString() == "Показать" } == true
        } }
        val notification = manager.activeNotifications.single { it.id == 13 }.notification
        val restore = notification.actions.single { it.title.toString() == "Показать" }
        assertTrue(notification.flags and android.app.Notification.FLAG_ONGOING_EVENT != 0)
        device.openNotification()
        // The OS owns the expanded action-row layout. Exercise the exact action
        // registered in our notification, rather than a specific SystemUI chevron.
        restore.actionIntent.send()
        device.pressBack(); device.pressHome(); device.waitForIdle(); bubble()
    }

    @Test fun draggingIsBoundedAndPositionSurvivesServiceRestartAndRotation() {
        start(); device.pressHome()
        val initial = bubble().visibleBounds
        device.swipe(initial.centerX(), initial.centerY(), 2, 2, 15)
        var rect = bubble().visibleBounds
        assertTrue(rect.left >= 0 && rect.top >= 0)
        device.swipe(rect.centerX(), rect.centerY(), device.displayWidth - 2, device.displayHeight - 2, 15)
        rect = bubble().visibleBounds
        assertTrue(rect.right <= device.displayWidth && rect.bottom <= device.displayHeight)
        val saved = context.getSharedPreferences("13th_overlay_v1", 0).getFloat("x", -1f)
        assertTrue(saved in 0f..1f)
        context.stopService(Intent(context, OverlayService::class.java))
        assertTrue(device.wait(Until.gone(bubbleSelector), 5000))
        instrumentation.runOnMainSync { activity?.finishAndRemoveTask() }
        launchActivity()
        start()
        assertEquals(saved, context.getSharedPreferences("13th_overlay_v1", 0).getFloat("x", -1f), 0.02f)
        device.setOrientationLeft(); device.waitForIdle()
        rect = bubble().visibleBounds
        assertTrue(rect.left >= 0 && rect.top >= 0 && rect.right <= device.displayWidth && rect.bottom <= device.displayHeight)
        // CI once delivered UiObject2's 16ms click over 532ms during rotation,
        // correctly triggering our long press. Exercise the accessible click
        // action here; ordinary physical taps are covered by the menu tests.
        fun click(node: AccessibilityNodeInfo?): Boolean {
            if (node == null) return false
            if (node.contentDescription?.toString() == OverlayService.BUBBLE_DESCRIPTION) {
                return node.performAction(AccessibilityNodeInfo.ACTION_CLICK)
            }
            return (0 until node.childCount).any { click(node.getChild(it)) }
        }
        assertTrue("Rotated overlay must expose its click action", instrumentation.uiAutomation.windows.any { click(it.root) })
        val menuItem = device.wait(Until.findObject(By.text("Закрыть меню")), 5000)
        assertNotNull(menuItem)
        assertTrue(menuItem!!.visibleBounds.bottom <= device.displayHeight)
    }

    @Test fun longPressOpensReplyInAlreadyRunningActivity() {
        start(); device.pressHome()
        val rect = bubble().visibleBounds
        device.swipe(rect.centerX(), rect.centerY(), rect.centerX(), rect.centerY(), 150)
        assertTrue(device.wait(Until.hasObject(By.text("КОД ОТВЕТА")), 8000))
        instrumentation.runOnMainSync { assertTrue("Existing activity must receive the reply intent", activity!!.replyRequest > 0) }
        assertFalse(device.hasObject(By.text("Открыть анализ")))
    }

    @Test fun deniedAndRevokedPermissionStopWithoutCrash() {
        device.executeShellCommand("appops set $pkg SYSTEM_ALERT_WINDOW deny")
        instrumentation.runOnMainSync { activity!!.startOverlay() }
        assertTrue(device.wait(Until.gone(bubbleSelector), 5000))
        awaitState { !OverlayService.running }
        device.executeShellCommand("appops set $pkg SYSTEM_ALERT_WINDOW allow")
        start()
        device.executeShellCommand("appops set $pkg SYSTEM_ALERT_WINDOW deny")
        assertTrue(device.wait(Until.gone(bubbleSelector), 5000))
        awaitState { !OverlayService.running }
    }

    @Test fun repeatedStartDoesNotDuplicateOverlayAndStopRemovesMenu() {
        start(); instrumentation.runOnMainSync { activity!!.startOverlay(); activity!!.startOverlay() }
        device.waitForIdle()
        assertEquals(1, device.findObjects(bubbleSelector).size)
        bubble().click()
        assertTrue(device.wait(Until.hasObject(By.text("Открыть анализ")), 5000))
        context.stopService(Intent(context, OverlayService::class.java))
        assertTrue(device.wait(Until.gone(bubbleSelector), 5000))
        assertTrue(device.wait(Until.gone(By.text("Открыть анализ")), 5000))
    }
}
