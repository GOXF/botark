package com.qybaihe.botark

import com.qybaihe.botark.model.FOLD_KEEP
import com.qybaihe.botark.model.foldedPreview
import com.qybaihe.botark.model.lineCount
import com.qybaihe.botark.model.shouldFold
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test

class LongMessageTest {
    private fun lines(n: Int) = (1..n).joinToString("\n") { "第 $it 行" }

    @Test
    fun foldsOnlyOverTwentyLines() {
        assertFalse(shouldFold(""))
        assertFalse(shouldFold(lines(20)))
        assertTrue(shouldFold(lines(21)))
        assertTrue(shouldFold(lines(40).replace("\n", "\r\n")))
    }

    @Test
    fun countsSourceLinesIncludingBlankOnes() {
        assertEquals(0, lineCount(""))
        assertEquals(1, lineCount("一行"))
        assertEquals(3, lineCount("a\n\nb"))
        assertEquals(40, lineCount(lines(40)))
    }

    @Test
    fun previewKeepsTheFirstTwelveLines() {
        val p = foldedPreview(lines(40))
        assertEquals(FOLD_KEEP, lineCount(p))
        assertTrue(p.startsWith("第 1 行\n"))
        assertTrue(p.endsWith("第 12 行"))
    }
}
