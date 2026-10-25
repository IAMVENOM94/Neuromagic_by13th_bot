package com.thirteenth.codedating

enum class Speaker(val label: String) { UNKNOWN("Уточнить автора"), INCOMING("Собеседница"), OUTGOING("Я") }
data class DraftMessage(val text: String, val speaker: Speaker = Speaker.UNKNOWN, val confidence: Int? = null)
data class OcrLine(val text: String, val left: Int, val top: Int, val right: Int, val bottom: Int, val confidence: Int)
data class ConversationDraft(val name: String = "", val messages: List<DraftMessage> = emptyList()) {
    fun asText() = messages.filter { it.text.isNotBlank() }.joinToString("\n") { "${it.speaker.label}: ${it.text.trim()}" }
}

object DraftParser {
    fun manual(text: String): ConversationDraft = ConversationDraft(messages = text.lines().filter { it.isNotBlank() }.map { line ->
        val trimmed = line.trim()
        val role = when {
            trimmed.startsWith("Я:", true) -> Speaker.OUTGOING
            trimmed.startsWith("Она:", true) || trimmed.startsWith("Собеседница:", true) -> Speaker.INCOMING
            else -> Speaker.UNKNOWN
        }
        DraftMessage(if (role == Speaker.UNKNOWN && !trimmed.startsWith("Уточнить автора:", true)) trimmed else trimmed.substringAfter(':').trim(), role)
    })

    fun fromLines(lines: List<OcrLine>, width: Int, height: Int): ConversationDraft {
        val ordered = lines.filter { it.text.isNotBlank() }.sortedWith(compareBy<OcrLine> { it.top }.thenBy { it.left })
        // Position is only a suggestion: messengers and RTL layouts differ.
        val messages = ordered.map {
            val speaker = when {
                it.left > width * .28 && it.right > width * .8 -> Speaker.OUTGOING
                it.left < width * .15 && it.right < width * .75 -> Speaker.INCOMING
                else -> Speaker.UNKNOWN
            }
            DraftMessage(it.text.trim(), speaker, it.confidence)
        }
        val name = ordered.firstOrNull {
            it.top < height * .2 && it.text.length in 2..40 && it.text.any(Char::isLetter) &&
                it.left > width * .15 && it.right < width * .85
        }?.text?.trim().orEmpty()
        // Keep every line, including a possible heading, until the user reviews it.
        return ConversationDraft(name, messages)
    }
}
