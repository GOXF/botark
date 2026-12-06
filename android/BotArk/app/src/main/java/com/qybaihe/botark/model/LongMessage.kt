package com.qybaihe.botark.model

/**
 * #93 long-message fold (user 2026-12-06 21:21 北京「开工」): more than [FOLD_OVER] lines folds,
 * the folded bubble shows the first [FOLD_KEEP] lines plus 「展开全文 · 共 N 行」.
 */
const val FOLD_OVER = 20
const val FOLD_KEEP = 12

/** Source lines of a message, the same count the 「共 N 行」 label shows. */
fun lineCount(text: String): Int = if (text.isEmpty()) 0 else text.replace("\r\n", "\n").split('\n').size

fun shouldFold(text: String): Boolean = lineCount(text) > FOLD_OVER

/** The first [FOLD_KEEP] lines; an unclosed code fence there is fine (the Markdown parser closes it at the end). */
fun foldedPreview(text: String): String = text.replace("\r\n", "\n").split('\n').take(FOLD_KEEP).joinToString("\n")
