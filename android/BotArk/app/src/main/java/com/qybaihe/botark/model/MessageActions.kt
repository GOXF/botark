package com.qybaihe.botark.model

/** #92 long-press menu entries, in menu order. */
enum class MessageAction(val label: String) {
    COPY("复制"),
    QUOTE("引用"),
    RESEND("再发一次"),
    RECALL("撤回")
}

/** A quote waiting above the composer. [quote] is what the bot sees after `> `. */
data class ReplyDraft(val messageId: String, val who: String, val quote: String)

/** Longest quote the phone sends; the desktop caps at 2000 too. */
const val MAX_REPLY_QUOTE_CHARS = 2000

/** Same as the desktop's 引用回复: whitespace collapsed to single spaces. */
fun quoteSnippet(text: String): String =
    text.replace(Regex("\\s+"), " ").trim().take(MAX_REPLY_QUOTE_CHARS)

/** Text a bot gets for a quote reply, matching the desktop (`> 引文` then a blank line). */
fun quotedOutboundText(quote: String, text: String): String =
    "> ${quote.replace("\n", "\n> ")}\n\n$text"

/** Menu for a message: recall only on your own, resend/recall need a target the desktop knows. */
fun menuActions(message: SyncedMessage, canResend: Boolean, canRecall: Boolean): List<MessageAction> = buildList {
    if (message.text.isNotBlank()) {
        add(MessageAction.COPY)
        add(MessageAction.QUOTE)
    }
    if (canResend) add(MessageAction.RESEND)
    if (message.isUser && canRecall) add(MessageAction.RECALL)
}

/** The user message a bot reply answered: the last visible one before it (desktop 再发一次 on a reply). */
fun answeredAsk(messages: List<SyncedMessage>, botMessageId: String): SyncedMessage? {
    val idx = messages.indexOfFirst { it.id == botMessageId }
    if (idx < 0) return null
    return messages.subList(0, idx).lastOrNull { it.isUser && !it.recalled }
}

/** Who a sent quote refers to: "你" for your own message, the bot's name for a reply. */
fun quoteAuthor(messages: List<SyncedMessage>, replyToId: String?, botName: String): String {
    if (replyToId == null) return botName
    val hit = messages.firstOrNull { it.id == replyToId || it.id.removePrefix("grok_u_").removePrefix("grok_") == replyToId }
    return if (hit?.isUser == true) "你" else botName
}
