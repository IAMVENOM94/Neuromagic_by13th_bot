package com.thirteenth.codedating

import android.content.Intent
import android.os.Build
import android.os.SystemClock
import androidx.test.core.app.ActivityScenario
import androidx.test.ext.junit.runners.AndroidJUnit4
import androidx.test.platform.app.InstrumentationRegistry
import androidx.test.uiautomator.By
import androidx.test.uiautomator.UiDevice
import androidx.test.uiautomator.UiObject2
import androidx.test.uiautomator.Until
import androidx.test.runner.lifecycle.ActivityLifecycleMonitorRegistry
import androidx.test.runner.lifecycle.Stage
import android.util.Log
import org.junit.After
import org.junit.Assert.*
import org.junit.Before
import org.junit.Test
import org.junit.Rule
import org.junit.rules.TestWatcher
import org.junit.runner.Description
import org.junit.runner.RunWith
import java.io.File
import kotlin.math.abs

@RunWith(AndroidJUnit4::class)
class OverlayLifecycleTest {
    private val instrumentation = InstrumentationRegistry.getInstrumentation()
    private val context = instrumentation.targetContext
    private val device = UiDevice.getInstance(instrumentation)
    private val pkg = context.packageName
    private var scenario: ActivityScenario<MainActivity>? = null
    private val bubbleSelector = By.desc(OverlayService.BUBBLE_DESCRIPTION)

    @get:Rule val diagnostics = object : TestWatcher() {
        override fun failed(error: Throwable, description: Description) {
            val directory = File(context.getExternalFilesDir(null), "qa").apply { mkdirs() }
            runCatching { device.takeScreenshot(File(directory, "${description.methodName}.png")) }
            runCatching { device.dumpWindowHierarchy(File(directory, "${description.methodName}.xml")) }
            runCatching { File(directory, "${description.methodName}-windows.txt").writeText(device.executeShellCommand("dumpsys window windows")) }
            preserveDiagnostics(directory)
        }
    }

    @Before fun prepare() {
        device.wakeUp()
        device.pressHome()
        device.waitForIdle()
        context.stopService(Intent(context, OverlayService::class.java))
        device.executeShellCommand("appops set $pkg SYSTEM_ALERT_WINDOW allow")
        if (Build.VERSION.SDK_INT >= 33) device.executeShellCommand("pm grant $pkg android.permission.POST_NOTIFICATIONS")
        device.setOrientationNatural()
        scenario = ActivityScenario.launch(MainActivity::class.java)
    }

    @After fun cleanup() {
        context.stopService(Intent(context, OverlayService::class.java))
        device.executeShellCommand("appops set $pkg SYSTEM_ALERT_WINDOW allow")
        device.unfreezeRotation()
        instrumentation.runOnMainSync {
            val monitor = ActivityLifecycleMonitorRegistry.getInstance()
            listOf(Stage.CREATED, Stage.STARTED, Stage.RESUMED, Stage.PAUSED, Stage.STOPPED)
                .flatMap { monitor.getActivitiesInStage(it).toList() }.distinct()
                .filterIsInstance<MainActivity>().forEach { it.finish() }
        }
        scenario?.close()
    }

    private fun start() {
        scenario!!.onActivity { it.startOverlay() }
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
        device.openNotification()
        device.wait(Until.findObject(By.text("13TH · Плавающая кнопка")), 5000)?.let { title ->
            val area = title.visibleBounds
            val expand = device.findObjects(By.res("android", "expand_button"))
                .minByOrNull { abs(it.visibleBounds.centerY() - area.centerY()) }
            if (expand != null) expand.click()
            else device.swipe(area.centerX(), area.centerY(), area.centerX(), area.centerY() + 350, 20)
        }
        val show = device.wait(Until.findObject(By.text("Показать")), 5000)
            ?: device.wait(Until.findObject(By.text("ПОКАЗАТЬ")), 2000)
            ?: throw AssertionError("Restore action not available in notification")
        show.click(); device.pressBack(); bubble()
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
        scenario?.close(); scenario = ActivityScenario.launch(MainActivity::class.java)
        start()
        assertEquals(saved, context.getSharedPreferences("13th_overlay_v1", 0).getFloat("x", -1f), 0.02f)
        device.setOrientationLeft(); device.waitForIdle()
        rect = bubble().visibleBounds
        assertTrue(rect.left >= 0 && rect.top >= 0 && rect.right <= device.displayWidth && rect.bottom <= device.displayHeight)
        bubble().click()
        val menuItem = device.wait(Until.findObject(By.text("Закрыть меню")), 5000)
        assertNotNull(menuItem)
        assertTrue(menuItem!!.visibleBounds.bottom <= device.displayHeight)
    }

    @Test fun longPressOpensReplyInAlreadyRunningActivity() {
        start(); device.pressHome()
        val rect = bubble().visibleBounds
        device.swipe(rect.centerX(), rect.centerY(), rect.centerX(), rect.centerY(), 150)
        assertTrue(device.wait(Until.hasObject(By.text("КОД ОТВЕТА")), 8000))
        scenario!!.onActivity { assertTrue("Existing activity must receive the reply intent", it.replyRequest > 0) }
        assertFalse(device.hasObject(By.text("Открыть анализ")))
    }

    @Test fun deniedAndRevokedPermissionStopWithoutCrash() {
        device.executeShellCommand("appops set $pkg SYSTEM_ALERT_WINDOW deny")
        scenario!!.onActivity { it.startOverlay() }
        assertTrue(device.wait(Until.gone(bubbleSelector), 5000))
        awaitState { !OverlayService.running }
        device.executeShellCommand("appops set $pkg SYSTEM_ALERT_WINDOW allow")
        start()
        device.executeShellCommand("appops set $pkg SYSTEM_ALERT_WINDOW deny")
        assertTrue(device.wait(Until.gone(bubbleSelector), 5000))
        awaitState { !OverlayService.running }
    }

    @Test fun repeatedStartDoesNotDuplicateOverlayAndStopRemovesMenu() {
        start(); scenario!!.onActivity { it.startOverlay(); it.startOverlay() }
        device.waitForIdle()
        assertEquals(1, device.findObjects(bubbleSelector).size)
        bubble().click()
        assertTrue(device.wait(Until.hasObject(By.text("Открыть анализ")), 5000))
        context.stopService(Intent(context, OverlayService::class.java))
        assertTrue(device.wait(Until.gone(bubbleSelector), 5000))
        assertTrue(device.wait(Until.gone(By.text("Открыть анализ")), 5000))
    }
}
