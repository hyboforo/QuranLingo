package com.quranlingo.learning

import com.fasterxml.jackson.databind.JsonNode
import java.time.Duration
import java.time.Instant
import java.time.LocalDate
import kotlin.math.max
import kotlin.math.min
import kotlin.math.roundToInt

/**
 * Levels grow further apart as they go: level 2 at 50 XP, 3 at 150, 4 at 300, 5 at 500. The nth level starts at
 * 25·n·(n−1) XP, so each level takes 50 XP more than the one before.
 */
object Levels {
    fun startOf(level: Int): Int = 25 * level * (level - 1)

    fun of(totalXp: Int): LevelView {
        var level = 1
        while (startOf(level + 1) <= totalXp) level++
        val start = startOf(level)
        val next = startOf(level + 1)
        return LevelView(level, totalXp - start, next - start, next)
    }
}

data class LevelView(val level: Int, val xpIntoLevel: Int, val xpForLevel: Int, val nextLevelAt: Int)

/** Streaks are runs of consecutive days with at least one finished lesson or practice session. */
object Streaks {
    /**
     * The run that is still alive: it ends today, or yesterday (today isn't over, so yesterday's streak can still be
     * kept). A run that ended before yesterday is broken, and the current streak is 0.
     */
    fun current(days: Collection<LocalDate>, today: LocalDate): Int {
        val set = days.toHashSet()
        var day = if (today in set) today else today.minusDays(1)
        var count = 0
        while (day in set) {
            count++
            day = day.minusDays(1)
        }
        return count
    }

    fun longest(days: Collection<LocalDate>): Int {
        var best = 0
        var run = 0
        var previous: LocalDate? = null
        for (day in days.toSortedSet()) {
            run = if (previous != null && previous.plusDays(1) == day) run + 1 else 1
            best = max(best, run)
            previous = day
        }
        return best
    }
}

/**
 * A light SM-2: a skill answered right every time in a session is pushed further out (1 day, then 3, then growing by
 * its ease); a skill with a mistake is due again straight away, and gets a little harder to push out.
 */
object SpacedRepetition {
    data class State(val repetitions: Int, val ease: Double, val intervalDays: Int)

    fun next(state: State?, allCorrect: Boolean, now: Instant): Pair<State, Instant> {
        val s = state ?: State(0, 2.5, 0)
        return if (allCorrect) {
            val repetitions = s.repetitions + 1
            val interval = when (repetitions) {
                1 -> 1
                2 -> 3
                else -> max(s.intervalDays + 1, (s.intervalDays * s.ease).roundToInt())
            }
            State(repetitions, min(3.0, s.ease + 0.1), interval) to now.plus(Duration.ofDays(interval.toLong()))
        } else {
            State(0, max(1.3, s.ease - 0.2), 0) to now
        }
    }
}

data class OptionRow(val id: String, val position: Int, val label: String?, val arabic: String?, val correct: Boolean, val matchKey: String?)

/**
 * Checks an answer against the exercise as the database has it, so a modified app can't award itself XP. The app
 * grades too, for instant feedback, using the same rules (mobile/src/lib/grading.ts).
 */
object Grader {
    /** Whether [answer] is right; throws [IllegalArgumentException] if it isn't a well-formed answer to [type]. */
    fun grade(type: String, options: List<OptionRow>, answer: JsonNode): Boolean = when (type) {
        "MULTIPLE_CHOICE", "LISTEN_SELECT", "FILL_MISSING", "READING_COMPREHENSION" -> {
            val chosen = answer["optionId"]?.asText() ?: throw IllegalArgumentException("optionId is missing")
            val option = options.firstOrNull { it.id == chosen } ?: throw IllegalArgumentException("not one of this exercise's options")
            option.correct
        }
        "MATCH_PAIRS" -> {
            // The app only accepts right pairs, so a finished match is always complete; it counts as right only if
            // no wrong pair was tried on the way.
            val pairs = answer["pairs"] ?: throw IllegalArgumentException("pairs are missing")
            val byId = options.associateBy { it.id }
            val matched = pairs.map { p ->
                val a = byId[p[0]?.asText()] ?: throw IllegalArgumentException("unknown option in pairs")
                val b = byId[p[1]?.asText()] ?: throw IllegalArgumentException("unknown option in pairs")
                if (a.matchKey == null || a.matchKey != b.matchKey || a.id == b.id) throw IllegalArgumentException("pairs don't match")
                setOf(a.id, b.id)
            }
            if (matched.flatten().toSet() != options.map { it.id }.toSet()) throw IllegalArgumentException("not every option is paired")
            (answer["mistakes"]?.asInt() ?: 0) == 0
        }
        "ARRANGE", "VERSE_SEQUENCE" -> {
            val order = answer["order"]?.map { it.asText() } ?: throw IllegalArgumentException("order is missing")
            val byId = options.associateBy { it.id }
            if (order.size != options.size || order.toSet() != byId.keys) throw IllegalArgumentException("order must use every option once")
            order.mapIndexed { i, id -> byId.getValue(id).matchKey == i.toString() }.all { it }
        }
        "FLASHCARD", "LISTEN_REPEAT" -> answer["knewIt"]?.asBoolean() ?: true
        else -> throw IllegalArgumentException("exercise type $type isn't answered")
    }
}

/** One challenge a day, the same for everyone, worth a small bonus. */
enum class DailyChallenge(val title: String, val target: Int) {
    PERFECT_LESSON("Finish a lesson with no mistakes", 1),
    TWO_LESSONS("Finish two lessons", 2),
    PRACTICE_SESSION("Finish a practice session", 1);

    companion object {
        const val BONUS_XP = 10
        fun forDay(day: LocalDate): DailyChallenge = entries[Math.floorMod(day.toEpochDay(), entries.size.toLong()).toInt()]
    }
}
