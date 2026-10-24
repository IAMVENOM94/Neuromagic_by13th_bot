package com.thirteenth.codedating

import android.content.Intent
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
class ConversationReviewTest {
    private val instrumentation = InstrumentationRegistry.getInstrumentation()
    private val context = instrumentation.targetContext
    private val device = UiDevice.getInstance(instrumentation)
    private var activity: MainActivity? = null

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
    private fun cleanup() {
        instrumentation.runOnMainSync { ScreenInput.clear(); activity?.finishAndRemoveTask() }
    }
    private fun findText(text: String): UiObject2 {
        device.waitForIdle()
        for (direction in listOf(Direction.UP, Direction.DOWN)) {
            repeat(10) {
                device.findObject(By.text(text))?.let { return it }
                device.findObject(By.scrollable(true))?.scroll(direction, .65f)
                device.waitForIdle()
            }
        }
        throw AssertionError("Review control missing: $text")
    }
    @Test fun userCanCorrectTextAndAuthorBeforeApplyingConversation() {
        device.wakeUp(); device.pressBack(); device.pressHome()
        context.stopService(Intent(context, OverlayService::class.java))
        instrumentation.runOnMainSync {
            ScreenInput.clear()
            ScreenInput.draft = ConversationDraft("Мария", listOf(DraftMessage("Старый текст", Speaker.INCOMING)))
        }
        activity = instrumentation.startActivitySync(Intent(context, MainActivity::class.java).apply {
            addFlags(Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_CLEAR_TASK); putExtra("open_reply", true)
        }) as MainActivity
        val input = findText("Старый текст")
        input.click(); input.text = "Исправлено вручную"
        device.pressBack()
        findText("1. Собеседница").click()
        instrumentation.runOnMainSync {
            assertEquals("Исправлено вручную", ScreenInput.draft.messages.single().text)
            assertEquals(Speaker.OUTGOING, ScreenInput.draft.messages.single().speaker)
        }
        findText("ПРИМЕНИТЬ ИСПРАВЛЕННЫЙ ДИАЛОГ").click()
        assertNotNull(findText("Я: Исправлено вручную"))
    }
}
