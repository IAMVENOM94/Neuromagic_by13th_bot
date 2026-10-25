package com.thirteenth.codedating

import android.content.Context
import android.content.ClipboardManager
import android.content.Intent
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

@RunWith(AndroidJUnit4::class)
class ResponseUiTest {
    @get:Rule val compose = createEmptyComposeRule()
    private val instrumentation = InstrumentationRegistry.getInstrumentation()
    private val context = instrumentation.targetContext
    private val device = UiDevice.getInstance(instrumentation)
    @Test fun consentGenerateEditRewriteExplainAndCopyPreserveUserControl() {
        val store = BackendConfigStore(context)
        val previous = store.load()
        val prefs = context.getSharedPreferences("13th_private_v1", 0)
        val previousCharacter = listOf("humor", "flirt", "bold", "romance").associateWith { if (prefs.contains(it)) prefs.getInt(it, 50) else null }
        var activity: MainActivity? = null
        IntelligenceClientTest.Server(200, ReplyClientTest.FIXTURE, 3).use { server ->
            try {
                device.wakeUp(); device.pressBack(); device.pressHome(); device.setOrientationNatural()
                context.stopService(Intent(context, OverlayService::class.java))
                instrumentation.runOnMainSync {
                    ScreenInput.clear(); IntelligenceSession.clear()
                    store.save(BackendConfig(server.origin, ReplyClientTest.TOKEN))
                }
                activity = instrumentation.startActivitySync(Intent(context, MainActivity::class.java).apply {
                    addFlags(Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_CLEAR_TASK); putExtra("open_reply", true)
                }) as MainActivity
                compose.onNodeWithText("Характер").performClick()
                compose.onNodeWithText("Спокойный").performScrollTo().performClick()
                compose.onNodeWithTag("character-Юмор").performScrollTo().performSemanticsAction(SemanticsActions.SetProgress) { it(33f) }
                compose.onNodeWithText("Выбран: Свои настройки").assertExists()
                instrumentation.runOnMainSync { activity?.finishAndRemoveTask() }
                compose.waitForIdle()
                activity = instrumentation.startActivitySync(Intent(context, MainActivity::class.java).apply {
                    addFlags(Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_CLEAR_TASK); putExtra("open_reply", true)
                }) as MainActivity
                compose.onNode(hasSetTextAction()).performScrollTo().performTextReplacement("Она: Хочу погулять в субботу")
                compose.onNodeWithText("СОЗДАТЬ ТРИ ОТВЕТА").performScrollTo().assertIsNotEnabled()
                assertEquals(0, server.requestCount)
                compose.onNode(isToggleable()).performScrollTo().performClick()
                compose.onNodeWithTag("reply-intensity").performScrollTo().performSemanticsAction(SemanticsActions.SetProgress) { it(37f) }
                compose.onNodeWithText("СОЗДАТЬ ТРИ ОТВЕТА").performScrollTo().performClick()
                val generated = JSONObject(server.received().body)
                assertEquals(37, generated.getInt("intensity"))
                fun assertCharacter(payload: JSONObject) {
                    val character = payload.getJSONObject("character")
                    assertEquals(33, character.getInt("humor")); assertEquals(10, character.getInt("flirt"))
                    assertEquals(25, character.getInt("bold")); assertEquals(15, character.getInt("romance"))
                }
                assertCharacter(generated)
                compose.waitUntil(10000) { IntelligenceSession.replies.size == 3 }
                compose.waitUntil(3000) {
                    var accepting = true
                    instrumentation.runOnMainSync { accepting = (context.getSystemService(Context.INPUT_METHOD_SERVICE) as InputMethodManager).isAcceptingText }
                    !accepting
                }
                instrumentation.runOnMainSync {
                    assertFalse((context.getSystemService(Context.INPUT_METHOD_SERVICE) as InputMethodManager).isAcceptingText)
                }
                compose.onNodeWithTag("reply-select-natural").performScrollTo().performClick()
                compose.onNodeWithTag("reply-editor-natural").performScrollTo().performTextReplacement("Мой ответ перед переработкой")
                compose.onNodeWithTag("reply-shorter-natural").performScrollTo().performClick()
                val rewrite = JSONObject(server.received().body)
                assertEquals("Мой ответ перед переработкой", rewrite.getString("selected_text"))
                assertCharacter(rewrite)
                compose.waitUntil(10000) { IntelligenceSession.replies.first().text == "Прогуляемся в субботу?" }
                compose.onNodeWithTag("reply-explain-natural").performScrollTo().performClick()
                val explanation = server.received()
                assertTrue(explanation.line.contains("/v1/replies/explain")); assertCharacter(JSONObject(explanation.body))
                compose.waitUntil(10000) { IntelligenceSession.replies.first().explanation != null }
                compose.onNodeWithTag("reply-explanation-natural").performScrollTo().assertIsDisplayed()
                compose.onNodeWithTag("reply-copy-natural").performScrollTo().performClick()
                instrumentation.runOnMainSync {
                    val clipboard = context.getSystemService(Context.CLIPBOARD_SERVICE) as ClipboardManager
                    assertEquals("Прогуляемся в субботу?", clipboard.primaryClip!!.getItemAt(0).text.toString())
                }
                assertEquals(3, server.requestCount)
                assertEquals(3, IntelligenceSession.replies.size)
            } catch (error: Throwable) {
                val directory = File(context.getExternalFilesDir(null), "qa").apply { mkdirs() }
                device.takeScreenshot(File(directory, "response-ui.png")); device.dumpWindowHierarchy(File(directory, "response-ui.xml"))
                device.executeShellCommand("mkdir -p /sdcard/Download/13th-qa")
                device.executeShellCommand("cp -R ${directory.absolutePath}/. /sdcard/Download/13th-qa/")
                throw error
            } finally {
                instrumentation.runOnMainSync {
                    activity?.finishAndRemoveTask()
                    if (previous.url.isNotBlank() && previous.token.isNotBlank()) store.save(previous) else store.clear()
                    val editor = prefs.edit()
                    previousCharacter.forEach { (key, value) -> if (value == null) editor.remove(key) else editor.putInt(key, value) }
                    editor.commit()
                    IntelligenceSession.clear(); ScreenInput.clear()
                }
                device.unfreezeRotation()
            }
        }
    }
}
