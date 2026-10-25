package com.thirteenth.codedating

import android.content.Intent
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
class DossierUiTest {
    @get:Rule val compose = createEmptyComposeRule()
    private val instrumentation = InstrumentationRegistry.getInstrumentation()
    private val context = instrumentation.targetContext
    private val device = UiDevice.getInstance(instrumentation)
    @Test fun createEditSelectPersonalizeSaveHistoryAndDeleteThroughUi() {
        val repository = DossierRepository(context)
        val original = repository.load()
        val connectionStore = BackendConfigStore(context)
        val connection = connectionStore.load()
        var activity: MainActivity? = null
        IntelligenceClientTest.Server(200, ReplyClientTest.FIXTURE).use { server ->
            try {
                device.wakeUp(); device.pressBack(); device.pressHome(); device.setOrientationNatural()
                instrumentation.runOnMainSync {
                    ScreenInput.clear(); IntelligenceSession.clear()
                    connectionStore.save(BackendConfig(server.origin, ReplyClientTest.TOKEN))
                }
                activity = instrumentation.startActivitySync(Intent(context, MainActivity::class.java).apply { addFlags(Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_CLEAR_TASK) }) as MainActivity
                compose.onNodeWithText("Досье").performClick()
                compose.onNodeWithText("+ НОВОЕ ЗНАКОМСТВО").performScrollTo().performClick()
                fun field(key: String, value: String) { compose.onNodeWithTag("dossier-field-$key").performScrollTo().performTextReplacement(value) }
                field("name", "Мария QA"); field("platform", "Тестовая площадка"); field("interests", "Астрономия и планетарии")
                field("preferences", "Не пьёт кофе, любит какао"); field("notes", "PRIVATE_NOTE_ONLY_LOCAL")
                compose.onNodeWithText("Сохранить карточку").performClick()
                val created = repository.load().items.single { it.name == "Мария QA" }
                compose.onNodeWithTag("dossier-select-${created.id}").performScrollTo().performClick()
                compose.onNodeWithText("Ответ").performClick()
                compose.onNode(hasSetTextAction()).performScrollTo().performTextReplacement("Она: Что предложишь на выходных?")
                compose.onNode(isToggleable()).performScrollTo().performClick()
                compose.onNodeWithText("СОЗДАТЬ ТРИ ОТВЕТА").performScrollTo().performClick()
                val payload = server.received().body
                assertEquals("Астрономия и планетарии", JSONObject(payload).getJSONObject("contact_profile").getString("interests"))
                assertFalse(payload.contains("PRIVATE_NOTE_ONLY_LOCAL"))
                compose.waitUntil(10000) { IntelligenceSession.replies.size == 3 }
                assertEquals("Мария QA", IntelligenceSession.replies.first().profileLabel)
                compose.onNodeWithText("ЗАПИСАТЬ КОНТЕКСТ В ДОСЬЕ").performScrollTo().performClick()
                assertTrue(repository.load().selected!!.history.contains("Что предложишь"))
                compose.onNodeWithText("Досье").performClick()
                compose.onNodeWithTag("dossier-edit-${created.id}").performScrollTo().performClick()
                field("facts", "Предпочитает прогулки днём")
                compose.onNodeWithText("Сохранить карточку").performClick()
                assertEquals("Предпочитает прогулки днём", repository.load().selected!!.facts)
                compose.onNodeWithTag("dossier-delete-${created.id}").performScrollTo().performClick()
                compose.onNodeWithText("Удалить карточку").performClick()
                assertFalse(repository.load().items.any { it.id == created.id }); assertNull(repository.load().selectedId)
            } catch (error: Throwable) {
                val dir = File(context.getExternalFilesDir(null), "qa").apply { mkdirs() }
                device.takeScreenshot(File(dir, "dossier-ui.png")); device.dumpWindowHierarchy(File(dir, "dossier-ui.xml"))
                device.executeShellCommand("mkdir -p /sdcard/Download/13th-qa"); device.executeShellCommand("cp -R ${dir.absolutePath}/. /sdcard/Download/13th-qa/")
                throw error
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
