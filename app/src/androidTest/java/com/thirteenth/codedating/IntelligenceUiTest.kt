package com.thirteenth.codedating

import android.content.Intent
import android.os.SystemClock
import androidx.test.ext.junit.runners.AndroidJUnit4
import androidx.test.platform.app.InstrumentationRegistry
import androidx.test.uiautomator.*
import androidx.compose.ui.test.*
import androidx.compose.ui.test.junit4.createEmptyComposeRule
import org.junit.Assert.*
import org.junit.Rule
import org.junit.Test
import org.junit.runner.RunWith
import java.io.File

@RunWith(AndroidJUnit4::class)
class IntelligenceUiTest {
    private val instrumentation = InstrumentationRegistry.getInstrumentation()
    private val context = instrumentation.targetContext
    private val device = UiDevice.getInstance(instrumentation)
    @get:Rule val compose = createEmptyComposeRule()

    private fun findText(text: String) = compose.onNodeWithText(text).performScrollTo()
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
                compose.onNode(hasSetTextAction()).performScrollTo().performTextReplacement("Она: Как прошёл день? 🙂")
                findText("АНАЛИЗИРОВАТЬ ДИАЛОГ").assertIsNotEnabled()
                assertEquals(0, server.requestCount)
                compose.onNode(isToggleable()).performScrollTo().assertIsOff().performClick().assertIsOn()
                val analyze = findText("АНАЛИЗИРОВАТЬ ДИАЛОГ")
                analyze.assertIsEnabled().performClick()
                assertTrue(org.json.JSONObject(server.received().body).getBoolean("consent_to_cloud"))
                val deadline = SystemClock.uptimeMillis() + 10000
                var complete = false
                while (!complete && SystemClock.uptimeMillis() < deadline) {
                    instrumentation.runOnMainSync { complete = IntelligenceSession.analysis != null }
                    SystemClock.sleep(100)
                }
                assertTrue("UI request did not produce a parsed analysis", complete)
                findText("РЕЗУЛЬТАТ АНАЛИЗА").assertIsDisplayed()
                findText("Тон: гипотезы").assertIsDisplayed()
                findText("Заинтересованность: гипотезы").assertIsDisplayed()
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
