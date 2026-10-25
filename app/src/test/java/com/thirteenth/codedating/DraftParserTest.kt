package com.thirteenth.codedating

import org.junit.Assert.*
import org.junit.Test

class DraftParserTest {
    @Test fun explicitPrefixesDetermineRolesAndOtherLinesStayUnknown() {
        val draft = DraftParser.manual("Я: Привет\n\nОна: Здравствуй\nГде встретимся?")
        assertEquals(listOf(Speaker.OUTGOING, Speaker.INCOMING, Speaker.UNKNOWN), draft.messages.map { it.speaker })
        assertEquals("Привет", draft.messages[0].text)
        assertTrue(draft.asText().endsWith("Уточнить автора: Где встретимся?"))
    }
    @Test fun geometricSuggestionsPreserveAllLinesInTopToBottomOrder() {
        val draft = DraftParser.fromLines(listOf(
            OcrLine("Мой ответ", 600, 400, 950, 440, 90),
            OcrLine("Мария", 350, 40, 600, 90, 92),
            OcrLine("Привет", 40, 200, 350, 250, 88)
        ), 1000, 1600)
        assertEquals("Мария", draft.name)
        assertEquals(listOf("Мария", "Привет", "Мой ответ"), draft.messages.map { it.text })
        assertEquals(Speaker.UNKNOWN, draft.messages[0].speaker)
        assertEquals(Speaker.INCOMING, draft.messages[1].speaker)
        assertEquals(Speaker.OUTGOING, draft.messages[2].speaker)
    }
}
