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
class RelationshipUiTest {
    @get:Rule val compose = createEmptyComposeRule()
    private val instrumentation = InstrumentationRegistry.getInstrumentation()
    private val context = instrumentation.targetContext
    private val device = UiDevice.getInstance(instrumentation)
    @Test fun modelSuggestionRequiresConfirmationAndManualOverridePersists() {
        val repository = DossierRepository(context)
        val original = repository.load()
        val dossier = Dossier(original.nextId(), "Этап QA", "Личные заметки не изменять")
        val connectionStore = BackendConfigStore(context)
        val connection = connectionStore.load()
        val fixture = JSONObject(instrumentation.context.assets.open("analysis-response.example.json").bufferedReader().use { it.readText() })
        fixture.getJSONObject("analysis").getJSONObject("relationship_progress")
            .put("suggested_stage", "planning_meeting").put("evidence", "Договорились встретиться в субботу в три.")
        var activity: MainActivity? = null
        IntelligenceClientTest.Server(200, fixture.toString()).use { server ->
            try {
                device.wakeUp(); device.pressBack(); device.pressHome(); device.setOrientationNatural()
                instrumentation.runOnMainSync {
                    ScreenInput.clear(); IntelligenceSession.clear()
                    repository.save(original.copy(items = original.items + dossier, selectedId = dossier.id))
                    connectionStore.save(BackendConfig(server.origin, ReplyClientTest.TOKEN))
                }
                activity = instrumentation.startActivitySync(Intent(context, MainActivity::class.java).apply {
                    addFlags(Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_CLEAR_TASK); putExtra("open_reply", true)
                }) as MainActivity
                compose.onNode(hasSetTextAction()).performScrollTo().performTextReplacement("Она: Встретимся в субботу в три у кафе.\nЯ: Договорились!")
                compose.onNode(isToggleable()).performScrollTo().performClick()
                compose.onNodeWithText("АНАЛИЗИРОВАТЬ ДИАЛОГ").performScrollTo().performClick()
                server.received()
                compose.waitUntil(10000) { IntelligenceSession.analysis?.progress != null }
                assertEquals(RelationshipStage.UNKNOWN, repository.load().selected!!.stage)
                compose.onNodeWithText("ПОДТВЕРДИТЬ ЭТАП").performScrollTo().assertIsEnabled().performClick()
                assertEquals(RelationshipStage.PLANNING_MEETING, repository.load().selected!!.stage)
                assertEquals(dossier.notes, repository.load().selected!!.notes)
                compose.onNodeWithText("Досье").performClick()
                compose.onNodeWithTag("dossier-edit-${dossier.id}").performScrollTo().performClick()
                compose.onNodeWithText("Этап: Подготовка к встрече").performScrollTo().performClick()
                compose.onNodeWithText("Флирт").performClick()
                compose.onNodeWithText("Сохранить карточку").performClick()
                assertEquals(RelationshipStage.FLIRT, DossierRepository(context).load().selected!!.stage)
                compose.onNodeWithText("Ответ").performClick()
                compose.onNodeWithText("ПОДТВЕРДИТЬ ЭТАП").performScrollTo().assertIsNotEnabled()
                assertEquals(RelationshipStage.FLIRT, repository.load().selected!!.stage)
                assertEquals(1, server.requestCount)
            } catch (error: Throwable) {
                val dir = File(context.getExternalFilesDir(null), "qa").apply { mkdirs() }
                device.takeScreenshot(File(dir, "relationship-ui.png")); device.dumpWindowHierarchy(File(dir, "relationship-ui.xml"))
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
