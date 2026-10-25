package com.thirteenth.codedating

import android.content.Intent
import android.content.Context
import android.view.inputmethod.InputMethodManager
import androidx.compose.ui.semantics.SemanticsActions
import androidx.compose.ui.test.*
import androidx.compose.ui.test.junit4.createEmptyComposeRule
import androidx.test.ext.junit.runners.AndroidJUnit4
import androidx.test.platform.app.InstrumentationRegistry
import androidx.test.uiautomator.UiDevice
import org.json.JSONObject
import org.junit.Assert.*
import org.junit.Rule
import org.junit.Test
import org.junit.runner.RunWith
import java.io.File

/** Real rendered Android screens with synthetic fixture data, never a live model call. */
@RunWith(AndroidJUnit4::class)
class VisualUiTest {
    @get:Rule val compose = createEmptyComposeRule()
    private val instrumentation = InstrumentationRegistry.getInstrumentation()
    private val context = instrumentation.targetContext
    private val device = UiDevice.getInstance(instrumentation)
    private val directory get() = File(context.getExternalFilesDir(null), "qa").apply { mkdirs() }
    private fun capture(name: String) {
        compose.waitForIdle()
        assertTrue(device.takeScreenshot(File(directory, "preview-$name.png")))
        device.dumpWindowHierarchy(File(directory, "preview-$name.xml"))
        device.executeShellCommand("mkdir -p /sdcard/Download/13th-qa")
        device.executeShellCommand("cp -R ${directory.absolutePath}/. /sdcard/Download/13th-qa/")
    }
    private fun align(tag: String) {
        val target = compose.onNodeWithTag(tag).performScrollTo()
        val root = compose.onNodeWithTag("app-scroll")
        val delta = target.fetchSemanticsNode().boundsInRoot.top - root.fetchSemanticsNode().boundsInRoot.top
        root.performSemanticsAction(SemanticsActions.ScrollBy) { it(0f, delta) }
        compose.waitForIdle()
    }
    @Test fun captureHomeDossiersCharacterInputLoadingRepliesAnalysisAndError() {
        val repository = DossierRepository(context)
        val original = repository.load()
        val connectionStore = BackendConfigStore(context)
        val connection = connectionStore.load()
        val dossier = Dossier(original.nextId(), "Мария · QA", platform = "Знакомство", interests = "Кофе, прогулки и старое кино",
            summary = "Обсуждаем выходные и прогулку у реки.", stage = RelationshipStage.ACQUAINTANCE)
        val fixture = JSONObject(instrumentation.context.assets.open("analysis-response.example.json").bufferedReader().use { it.readText() })
            .put("variants", JSONObject(ReplyClientTest.FIXTURE).getJSONObject("variants")).toString()
        var activity: MainActivity? = null
        IntelligenceClientTest.Server(200, fixture, maxRequests = 3, delayMillis = 5000,
            responseProvider = { index, _ -> if (index == 3) 429 to "{\"error\":{\"code\":\"provider_rate_limited\"}}" else 200 to fixture }).use { server ->
            try {
                device.wakeUp(); device.pressBack(); device.pressHome(); device.setOrientationNatural()
                context.stopService(Intent(context, OverlayService::class.java))
                instrumentation.runOnMainSync {
                    ScreenInput.clear(); IntelligenceSession.clear()
                    repository.save(DossierCollection(listOf(dossier), dossier.id))
                    connectionStore.save(BackendConfig(server.origin, ReplyClientTest.TOKEN))
                }
                activity = instrumentation.startActivitySync(Intent(context, MainActivity::class.java).apply {
                    addFlags(Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_CLEAR_TASK)
                }) as MainActivity
                compose.onNodeWithText("УВЕРЕННЕЕ В ДИАЛОГЕ").assertIsDisplayed()
                capture("home")
                compose.onNodeWithText("Досье").performClick(); capture("dossiers")
                compose.onNodeWithText("Характер").performClick(); align("character-controls"); capture("character")
                compose.onNodeWithText("Ответ").performClick()
                compose.onNode(hasSetTextAction()).performScrollTo().performTextReplacement("Она: В субботу хочу прогуляться у реки 🙂\nЯ: Отличная идея. Когда тебе удобно?")
                instrumentation.runOnMainSync {
                    (context.getSystemService(Context.INPUT_METHOD_SERVICE) as InputMethodManager)
                        .hideSoftInputFromWindow(activity!!.window.decorView.windowToken, 0)
                }
                device.waitForIdle()
                align("context-card"); capture("input")
                compose.onNode(isToggleable()).performScrollTo().performClick()
                align("response-controls")
                compose.onNodeWithText("СОЗДАТЬ ТРИ ОТВЕТА").performScrollTo().performClick()
                compose.waitUntil(2000) { IntelligenceSession.busy }; capture("loading")
                server.received(); compose.waitUntil(10000) { IntelligenceSession.replies.size == 3 }
                align("reply-card-natural"); capture("replies")
                compose.onNodeWithTag("reply-select-natural").performScrollTo().performClick()
                align("reply-card-natural"); capture("editor")
                compose.onNodeWithText("АНАЛИЗИРОВАТЬ ДИАЛОГ").performScrollTo().performClick()
                server.received(); compose.waitUntil(10000) { IntelligenceSession.analysis != null }
                align("analysis-card"); capture("analysis")
                compose.onNodeWithText("СОЗДАТЬ ТРИ ОТВЕТА").performScrollTo().performClick()
                server.received(); compose.waitUntil(10000) { IntelligenceSession.error != null }
                assertEquals(3, IntelligenceSession.replies.size)
                align("response-controls"); capture("error")
            } catch (failure: Throwable) {
                device.takeScreenshot(File(directory, "preview-failure.png"))
                device.dumpWindowHierarchy(File(directory, "preview-failure.xml"))
                device.executeShellCommand("mkdir -p /sdcard/Download/13th-qa")
                device.executeShellCommand("cp -R ${directory.absolutePath}/. /sdcard/Download/13th-qa/")
                throw failure
            } finally {
                instrumentation.runOnMainSync {
                    activity?.finishAndRemoveTask(); repository.save(original)
                    if (connection.url.isNotBlank() && connection.token.isNotBlank()) connectionStore.save(connection) else connectionStore.clear()
                    ScreenInput.clear(); IntelligenceSession.clear()
                }
                device.unfreezeRotation()
            }
        }
    }
}
