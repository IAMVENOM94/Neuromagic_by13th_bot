package com.thirteenth.codedating

import android.content.Intent
import android.os.SystemClock
import androidx.test.ext.junit.runners.AndroidJUnit4
import androidx.test.platform.app.InstrumentationRegistry
import androidx.test.uiautomator.*
import org.junit.Assert.*
import org.junit.Test
import org.junit.runner.RunWith
import java.io.File

@RunWith(AndroidJUnit4::class)
class IntelligenceUiTest {
    private val instrumentation = InstrumentationRegistry.getInstrumentation()
    private val context = instrumentation.targetContext
    private val device = UiDevice.getInstance(instrumentation)

    private fun findText(text: String): UiObject2 {
        for (direction in listOf(Direction.DOWN, Direction.UP)) {
            for (step in 0 until 10) {
                device.findObject(By.text(text))?.let { return it }
                // Compose can omit TYPE_VIEW_SCROLLED while its content moves.
                // Swipe in the outer padding, away from nested text editors.
                val x = (context.resources.displayMetrics.density * 10).toInt()
                val top = (device.displayHeight * .28f).toInt()
                val bottom = (device.displayHeight * .76f).toInt()
                if (direction == Direction.DOWN) device.swipe(x, bottom, x, top, 100)
                else device.swipe(x, top, x, bottom, 100)
                device.waitForIdle()
            }
        }
        throw AssertionError("Intelligence control missing: $text")
    }
    @Test fun cloudRequestRequiresConsentAndRendersHypothesesFromServerResponse() {
        val fixture = instrumentation.context.assets.open("analysis-response.example.json").bufferedReader().use { it.readText() }
        val store = BackendConfigStore(context)
        val previous = store.load()
        var activity: MainActivity? = null
        IntelligenceClientTest.Server(200, fixture).use { server ->
            try {
                device.wakeUp(); device.pressBack(); device.pressHome(); device.setOrientationNatural()
                context.stopService(Intent(context, OverlayService::class.java))
                instrumentation.runOnMainSync {
                    ScreenInput.clear(); IntelligenceSession.clear()
                    store.save(BackendConfig(server.origin, "ui-test-private-token-" + "x".repeat(32)))
                }
                activity = instrumentation.startActivitySync(Intent(context, MainActivity::class.java).apply {
                    addFlags(Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_CLEAR_TASK); putExtra("open_reply", true)
                }) as MainActivity
                assertTrue(device.wait(Until.hasObject(By.text("КОД ОТВЕТА")), 8000))
                findText("КОНТЕКСТ ДИАЛОГА")
                var input = device.findObject(By.clazz("android.widget.EditText"))
                for (step in 0 until 4) {
                    if (input != null) break
                    device.findObject(By.scrollable(true))?.scroll(Direction.DOWN, .3f)
                    input = device.findObject(By.clazz("android.widget.EditText"))
                }
                assertNotNull(input)
                input!!.click(); input.text = "Она: Как прошёл день? 🙂"
                device.waitForIdle(); device.pressBack()
                assertFalse(findText("АНАЛИЗИРОВАТЬ ДИАЛОГ").isEnabled)
                assertEquals(0, server.requestCount)
                findText("Разрешаю передать подтверждённый текст и выбранные вложения моему серверу и OpenAI для этого запроса.")
                val consent = device.findObject(By.clazz("android.widget.CheckBox"))
                assertNotNull(consent); consent!!.click()
                val analyze = findText("АНАЛИЗИРОВАТЬ ДИАЛОГ")
                assertTrue(analyze.isEnabled); analyze.click()
                assertTrue(server.received().body.contains("consent_to_cloud"))
                val deadline = SystemClock.uptimeMillis() + 10000
                var complete = false
                while (!complete && SystemClock.uptimeMillis() < deadline) {
                    instrumentation.runOnMainSync { complete = IntelligenceSession.analysis != null }
                    SystemClock.sleep(100)
                }
                assertTrue("UI request did not produce a parsed analysis", complete)
                assertNotNull(findText("РЕЗУЛЬТАТ АНАЛИЗА"))
                assertNotNull(findText("Тон: гипотезы"))
                assertNotNull(findText("Заинтересованность: гипотезы"))
                assertEquals(1, server.requestCount)
            } catch (failure: Throwable) {
                val directory = File(context.getExternalFilesDir(null), "qa").apply { mkdirs() }
                device.takeScreenshot(File(directory, "intelligence-ui.png"))
                device.dumpWindowHierarchy(File(directory, "intelligence-ui.xml"))
                device.executeShellCommand("mkdir -p /sdcard/Download/13th-qa")
                device.executeShellCommand("cp -R ${directory.absolutePath}/. /sdcard/Download/13th-qa/")
                throw failure
            } finally {
                instrumentation.runOnMainSync {
                    activity?.finishAndRemoveTask()
                    if (previous.url.isNotBlank() && previous.token.isNotBlank()) store.save(previous) else store.clear()
                    IntelligenceSession.clear(); ScreenInput.clear()
                }
                device.unfreezeRotation()
            }
        }
    }
}
