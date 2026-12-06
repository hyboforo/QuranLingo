package com.quranlingo.learning

import com.fasterxml.jackson.databind.ObjectMapper
import org.junit.jupiter.api.Test
import org.junit.jupiter.api.assertThrows
import java.time.Duration
import java.time.Instant
import java.time.LocalDate
import kotlin.test.assertEquals
import kotlin.test.assertFalse
import kotlin.test.assertTrue

class RulesTest {
    private val json = ObjectMapper()
    private val today = LocalDate.of(2026, 12, 6)

    @Test
    fun `levels start at 0, 50, 150, 300 and 500 XP`() {
        assertEquals(listOf(0, 50, 150, 300, 500), (1..5).map(Levels::startOf))
        assertEquals(1, Levels.of(0).level)
        assertEquals(1, Levels.of(49).level)
        assertEquals(2, Levels.of(50).level)
        assertEquals(LevelView(3, 10, 150, 300), Levels.of(160))
    }

    @Test
    fun `a streak survives until the end of the day after the last lesson`() {
        val days = listOf(today.minusDays(3), today.minusDays(2), today.minusDays(1))
        assertEquals(3, Streaks.current(days, today), "yesterday's run is still alive today")
        assertEquals(4, Streaks.current(days + today, today))
        assertEquals(0, Streaks.current(days, today.plusDays(1)), "a whole day missed breaks it")
        assertEquals(0, Streaks.current(emptyList(), today))
    }

    @Test
    fun `the longest streak is the longest run, wherever it is`() {
        val days = listOf(1, 2, 3, 5, 6, 10).map { today.minusDays(it.toLong()) }
        assertEquals(3, Streaks.longest(days))
        assertEquals(0, Streaks.longest(emptyList()))
    }

    @Test
    fun `revision pushes a known skill out 1, 3, then about 8 days, and makes a mistake due straight away`() {
        val now = Instant.parse("2026-12-06T10:00:00Z")
        val (first, due1) = SpacedRepetition.next(null, allCorrect = true, now)
        assertEquals(1, first.intervalDays)
        assertEquals(now.plus(Duration.ofDays(1)), due1)
        val (second, _) = SpacedRepetition.next(first, true, now)
        assertEquals(3, second.intervalDays)
        val (third, _) = SpacedRepetition.next(second, true, now)
        assertEquals(8, third.intervalDays)
        val (missed, dueSoon) = SpacedRepetition.next(third, allCorrect = false, now)
        assertEquals(0, missed.repetitions)
        assertTrue(missed.ease < third.ease)
        assertEquals(now, dueSoon)
    }

    private val choice = listOf(OptionRow("a", 1, "Bā", null, true, null), OptionRow("b", 2, "Tā", null, false, null))

    @Test
    fun `multiple choice is right only for the correct option`() {
        assertTrue(Grader.grade("MULTIPLE_CHOICE", choice, json.readTree("""{"optionId":"a"}""")))
        assertFalse(Grader.grade("MULTIPLE_CHOICE", choice, json.readTree("""{"optionId":"b"}""")))
        assertThrows<IllegalArgumentException> { Grader.grade("MULTIPLE_CHOICE", choice, json.readTree("""{"optionId":"z"}""")) }
    }

    private val pairs = listOf(
        OptionRow("1", 1, null, "ب", false, "ba"), OptionRow("2", 2, null, "ت", false, "ta"),
        OptionRow("3", 3, "Tā", null, false, "ta"), OptionRow("4", 4, "Bā", null, false, "ba"),
    )

    @Test
    fun `a match is right when complete with no wrong tries, and refused if a pair is wrong`() {
        assertTrue(Grader.grade("MATCH_PAIRS", pairs, json.readTree("""{"pairs":[["1","4"],["2","3"]],"mistakes":0}""")))
        assertFalse(Grader.grade("MATCH_PAIRS", pairs, json.readTree("""{"pairs":[["1","4"],["2","3"]],"mistakes":2}""")))
        assertThrows<IllegalArgumentException> { Grader.grade("MATCH_PAIRS", pairs, json.readTree("""{"pairs":[["1","3"],["2","4"]]}""")) }
        assertThrows<IllegalArgumentException> { Grader.grade("MATCH_PAIRS", pairs, json.readTree("""{"pairs":[["1","4"]]}""")) }
    }

    @Test
    fun `an arrangement is right only in the answer's order`() {
        val tiles = listOf(OptionRow("x", 1, null, "ت", false, "2"), OptionRow("y", 2, null, "ا", false, "0"), OptionRow("z", 3, null, "ب", false, "1"))
        assertTrue(Grader.grade("ARRANGE", tiles, json.readTree("""{"order":["y","z","x"]}""")))
        assertFalse(Grader.grade("ARRANGE", tiles, json.readTree("""{"order":["x","y","z"]}""")))
        assertThrows<IllegalArgumentException> { Grader.grade("ARRANGE", tiles, json.readTree("""{"order":["y","z"]}""")) }
    }

    @Test
    fun `the daily challenge turns over each day and comes back every three`() {
        val a = DailyChallenge.forDay(today)
        assertTrue(a != DailyChallenge.forDay(today.plusDays(1)))
        assertEquals(a, DailyChallenge.forDay(today.plusDays(3)))
    }
}
