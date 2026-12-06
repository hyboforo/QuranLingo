package com.quranlingo.learning

import com.fasterxml.jackson.databind.JsonNode
import com.fasterxml.jackson.databind.ObjectMapper
import com.quranlingo.curriculum.AnswerKey
import com.quranlingo.curriculum.Curriculum
import com.quranlingo.profile.ProfileService
import com.quranlingo.shared.ApiException
import com.quranlingo.shared.CurrentUser
import io.swagger.v3.oas.annotations.Operation
import io.swagger.v3.oas.annotations.tags.Tag
import jakarta.validation.Valid
import jakarta.validation.constraints.NotBlank
import jakarta.validation.constraints.NotNull
import jakarta.validation.constraints.Size
import org.springframework.jdbc.core.JdbcTemplate
import org.springframework.stereotype.Service
import org.springframework.transaction.annotation.Transactional
import org.springframework.web.bind.annotation.PathVariable
import org.springframework.web.bind.annotation.PostMapping
import org.springframework.web.bind.annotation.RequestBody
import org.springframework.web.bind.annotation.RequestMapping
import org.springframework.web.bind.annotation.RestController
import java.math.BigDecimal
import java.math.RoundingMode
import java.sql.Timestamp
import java.time.Clock
import java.time.Duration
import java.time.Instant
import java.time.LocalDate
import java.util.UUID

data class AttemptRequest(@field:NotNull val exerciseId: UUID, @field:NotNull val answer: JsonNode)

data class CompletionRequest(
    /** Made by the app when the lesson ends; sending the same one again (a retry, or an offline queue) counts once. */
    @field:NotBlank @field:Size(max = 64) val clientCompletionId: String,
    /** When the lesson was finished, for one finished offline. Kept within the last 7 days; otherwise now. */
    val completedAt: Instant? = null,
    /** Every answer, in the order given, wrong ones included. */
    @field:Size(min = 1, max = 200) @field:Valid val attempts: List<AttemptRequest>,
)

data class XpLine(val reason: String, val amount: Int)

data class CompletionResult(
    val completionId: UUID,
    /** False when this submission had already been recorded: nothing was awarded twice. */
    val recorded: Boolean,
    val xpEarned: Int,
    val xpBreakdown: List<XpLine>,
    val totalXp: Int,
    val level: LevelView,
    val leveledUp: Boolean,
    val accuracy: Double,
    val mistakes: Int,
    val streak: StreakView,
    /** True when this was the day's first lesson, so the streak grew. */
    val streakExtended: Boolean,
    val dailyGoal: DailyGoalView,
    val dailyGoalJustMet: Boolean,
    val challengeJustCompleted: Boolean,
    val newAchievements: List<EarnedAchievement>,
    /** The lesson this one opened, if any: the completion screen offers it next. */
    val nextLessonId: UUID?,
)

@Service
class CompletionService(
    private val jdbc: JdbcTemplate,
    private val json: ObjectMapper,
    private val curriculum: Curriculum,
    private val profiles: ProfileService,
    private val stats: LearnerStats,
    private val achievements: AchievementService,
    private val clock: Clock,
) {
    @Transactional
    fun completeLesson(userId: UUID, lessonId: UUID, request: CompletionRequest): CompletionResult {
        replay(userId, request.clientCompletionId)?.let { return it }
        curriculum.requireOpen(userId, lessonId)
        val required = curriculum.exercises(listOf(lessonId))[lessonId].orEmpty().filter { it.type != "TEACH" }.map { it.id }.toSet()
        return record(userId, "LESSON", lessonId, request, required, requireAll = true)
    }

    /** A practice session's exercises come from lessons the learner has already finished, and nowhere else. */
    @Transactional
    fun completePractice(userId: UUID, request: CompletionRequest): CompletionResult {
        replay(userId, request.clientCompletionId)?.let { return it }
        val finished = curriculum.progress(userId).filterValues { it.timesCompleted > 0 }.keys
        val allowed = curriculum.exercises(finished).values.flatten().filter { it.type != "TEACH" }.map { it.id }.toSet()
        val attempted = request.attempts.map { it.exerciseId }.toSet()
        if (!allowed.containsAll(attempted)) throw ApiException.badRequest("invalid_attempts", "Practice can only use exercises from lessons you've finished.")
        return record(userId, "PRACTICE", null, request, attempted, requireAll = false)
    }

    private fun record(userId: UUID, kind: String, lessonId: UUID?, request: CompletionRequest, required: Set<UUID>, requireAll: Boolean): CompletionResult {
        val now = clock.instant()
        val zone = profiles.zone(userId)
        val completedAt = request.completedAt?.takeIf { it.isAfter(now.minus(OFFLINE_WINDOW)) && it.isBefore(now.plusSeconds(300)) } ?: now
        val day = LocalDate.ofInstant(completedAt, zone)

        // Grade every attempt against the database, never the app's own verdict.
        val keys = curriculum.answerKey(required)
        val graded = request.attempts.map { a ->
            val key = keys[a.exerciseId] ?: throw ApiException.badRequest("invalid_attempts", "An answer is for an exercise that isn't part of this lesson.")
            val correct = try {
                Grader.grade(key.type, key.options, a.answer)
            } catch (e: IllegalArgumentException) {
                throw ApiException.badRequest("invalid_attempts", "An answer couldn't be read: ${e.message}.")
            }
            Graded(key, a.answer, correct)
        }
        val byExercise = graded.groupBy { it.key.exerciseId }
        val unfinished = required.filter { id -> byExercise[id]?.none { it.correct } ?: true }
        if (requireAll && unfinished.isNotEmpty() || byExercise.values.any { tries -> tries.none { it.correct } }) {
            throw ApiException.badRequest("incomplete", "Every exercise needs a right answer before the lesson is finished.")
        }
        val exerciseCount = byExercise.size
        val mistakes = graded.count { !it.correct }
        val firstTryRight = byExercise.values.count { it.first().correct }
        val accuracy = BigDecimal(firstTryRight).divide(BigDecimal(exerciseCount.coerceAtLeast(1)), 4, RoundingMode.HALF_UP)

        val totalBefore = stats.totalXp(userId)
        val learnedTodayBefore = jdbc.queryForObject(
            "select exists (select 1 from streak_day where user_id = ? and day = ? and completions > 0)", Boolean::class.java, userId, day,
        )!!

        val completionId = jdbc.query(
            """
            insert into lesson_completion (user_id, lesson_id, kind, client_completion_id, completed_at, local_day, exercises, mistakes, accuracy, xp_earned)
            values (?, ?, ?, ?, ?, ?, ?, ?, ?, 0)
            on conflict (user_id, client_completion_id) do nothing
            returning id
            """.trimIndent(),
            { rs, _ -> rs.getObject(1, UUID::class.java) },
            userId, lessonId, kind, request.clientCompletionId, Timestamp.from(completedAt), day, exerciseCount, mistakes, accuracy,
        ).firstOrNull() ?: return replay(userId, request.clientCompletionId)!!

        val attemptNumbers = mutableMapOf<UUID, Int>()
        jdbc.batchUpdate(
            "insert into user_exercise_attempt (completion_id, user_id, exercise_id, attempt_number, correct, answer) values (?, ?, ?, ?, ?, ?::jsonb)",
            graded.map { g ->
                val n = attemptNumbers.merge(g.key.exerciseId, 1, Int::plus)!!
                arrayOf(completionId, userId, g.key.exerciseId, n, g.correct, json.writeValueAsString(g.answer))
            },
        )

        // XP: the lesson's reward the first time, half (at least 5) to repeat it, and a bonus for no mistakes.
        val lines = mutableListOf<XpLine>()
        if (lessonId != null) {
            val (reward, timesBefore) = jdbc.queryForObject(
                "select l.xp_reward, coalesce(p.times_completed, 0) from lesson l left join user_lesson_progress p on p.lesson_id = l.id and p.user_id = ? where l.id = ?",
                { rs, _ -> rs.getInt(1) to rs.getInt(2) }, userId, lessonId,
            )!!
            lines += if (timesBefore == 0) XpLine("LESSON", reward) else XpLine("LESSON_REPEAT", maxOf(5, reward / 2))
            jdbc.update(
                """
                insert into user_lesson_progress (user_id, lesson_id, times_completed, best_accuracy, first_completed_at, last_completed_at)
                values (?, ?, 1, ?, ?, ?)
                on conflict (user_id, lesson_id) do update set times_completed = user_lesson_progress.times_completed + 1,
                    best_accuracy = greatest(user_lesson_progress.best_accuracy, excluded.best_accuracy), last_completed_at = excluded.last_completed_at
                """.trimIndent(),
                userId, lessonId, accuracy, Timestamp.from(completedAt), Timestamp.from(completedAt),
            )
        } else {
            lines += XpLine("PRACTICE", PRACTICE_XP)
        }
        if (mistakes == 0) lines += XpLine("PERFECT_BONUS", PERFECT_BONUS)

        jdbc.update(
            """
            insert into streak_day (user_id, day, xp, completions) values (?, ?, 0, 1)
            on conflict (user_id, day) do update set completions = streak_day.completions + 1
            """.trimIndent(),
            userId, day,
        )

        // The day's goal and challenge: fixed when the day's row is made, then checked against what has now happened.
        val before = stats.dailyGoal(userId, day)
        val challenge = DailyChallenge.valueOf(before.challenge.code)
        val challengeJustCompleted = !before.challenge.completed && stats.challengeProgress(userId, day, challenge) >= challenge.target
        if (challengeJustCompleted) {
            jdbc.update("update daily_goal set challenge_completed_at = now() where user_id = ? and day = ?", userId, day)
            lines += XpLine("DAILY_CHALLENGE", DailyChallenge.BONUS_XP)
        }

        val reference = lessonId?.toString() ?: completionId.toString()
        jdbc.batchUpdate(
            "insert into xp_transaction (user_id, amount, reason, reference, local_day) values (?, ?, ?, ?, ?)",
            lines.map { arrayOf(userId, it.amount, it.reason, reference, day) },
        )
        val earned = lines.sumOf { it.amount }
        jdbc.update("update streak_day set xp = xp + ? where user_id = ? and day = ?", earned, userId, day)
        jdbc.update("update lesson_completion set xp_earned = ? where id = ?", earned, completionId)
        val goalJustMet = jdbc.update(
            "update daily_goal g set met_at = now() where user_id = ? and day = ? and met_at is null and goal_xp <= (select xp from streak_day s where s.user_id = g.user_id and s.day = g.day)",
            userId, day,
        ) == 1

        updateSkills(userId, graded, now)
        val earnedAchievements = achievements.award(userId)

        val total = totalBefore + earned
        val level = Levels.of(total)
        return CompletionResult(
            completionId = completionId,
            recorded = true,
            xpEarned = earned,
            xpBreakdown = lines,
            totalXp = total,
            level = level,
            leveledUp = level.level > Levels.of(totalBefore).level,
            accuracy = accuracy.toDouble(),
            mistakes = mistakes,
            streak = stats.streak(userId),
            streakExtended = !learnedTodayBefore && day == stats.today(userId),
            dailyGoal = stats.dailyGoal(userId, day),
            dailyGoalJustMet = goalJustMet,
            challengeJustCompleted = challengeJustCompleted,
            newAchievements = earnedAchievements,
            nextLessonId = lessonId?.let { nextLesson(userId) },
        )
    }

    /** Mastery counts every answer; revision is scheduled per skill, sooner if the session had a mistake for it. */
    private fun updateSkills(userId: UUID, graded: List<Graded>, now: Instant) {
        val bySkill = graded.flatMap { g -> g.key.skills.map { it to g.correct } }.groupBy({ it.first }, { it.second })
        bySkill.forEach { (skill, results) ->
            jdbc.update(
                """
                insert into user_skill (user_id, skill, attempts, correct, last_seen_at) values (?, ?, ?, ?, now())
                on conflict (user_id, skill) do update set attempts = user_skill.attempts + excluded.attempts,
                    correct = user_skill.correct + excluded.correct, last_seen_at = now()
                """.trimIndent(),
                userId, skill, results.size, results.count { it },
            )
            val state = jdbc.query(
                "select repetitions, ease, interval_days from revision_schedule where user_id = ? and item = ?",
                { rs, _ -> SpacedRepetition.State(rs.getInt(1), rs.getBigDecimal(2).toDouble(), rs.getInt(3)) }, userId, skill,
            ).firstOrNull()
            val (next, due) = SpacedRepetition.next(state, results.all { it }, now)
            jdbc.update(
                """
                insert into revision_schedule (user_id, item, repetitions, ease, interval_days, due_at, last_reviewed_at) values (?, ?, ?, ?, ?, ?, ?)
                on conflict (user_id, item) do update set repetitions = excluded.repetitions, ease = excluded.ease,
                    interval_days = excluded.interval_days, due_at = excluded.due_at, last_reviewed_at = excluded.last_reviewed_at
                """.trimIndent(),
                userId, skill, next.repetitions, BigDecimal.valueOf(next.ease).setScale(2, RoundingMode.HALF_UP), next.intervalDays,
                Timestamp.from(due), Timestamp.from(now),
            )
        }
    }

    private fun nextLesson(userId: UUID): UUID? =
        curriculum.path(userId, curriculum.defaultCourseSlug()).units.flatMap { it.lessons }.firstOrNull { it.current }?.id

    /** A submission already recorded: report it again, awarding nothing. */
    private fun replay(userId: UUID, clientCompletionId: String): CompletionResult? = jdbc.query(
        "select id, lesson_id, local_day, mistakes, accuracy, xp_earned from lesson_completion where user_id = ? and client_completion_id = ?",
        { rs, _ ->
            val total = stats.totalXp(userId)
            CompletionResult(
                completionId = rs.getObject(1, UUID::class.java),
                recorded = false,
                xpEarned = rs.getInt(6),
                xpBreakdown = emptyList(),
                totalXp = total,
                level = Levels.of(total),
                leveledUp = false,
                accuracy = rs.getBigDecimal(5).toDouble(),
                mistakes = rs.getInt(4),
                streak = stats.streak(userId),
                streakExtended = false,
                dailyGoal = stats.dailyGoal(userId, rs.getObject(3, LocalDate::class.java)),
                dailyGoalJustMet = false,
                challengeJustCompleted = false,
                newAchievements = emptyList(),
                nextLessonId = rs.getObject(2, UUID::class.java)?.let { nextLesson(userId) },
            )
        },
        userId, clientCompletionId,
    ).firstOrNull()

    private data class Graded(val key: AnswerKey, val answer: JsonNode, val correct: Boolean)

    companion object {
        const val PRACTICE_XP = 10
        const val PERFECT_BONUS = 5
        private val OFFLINE_WINDOW: Duration = Duration.ofDays(7)
    }
}

@Tag(name = "Learning")
@RestController
@RequestMapping("/api")
class CompletionController(private val completions: CompletionService) {

    @Operation(summary = "Finish a lesson: every answer is re-graded, then XP, streak, daily goal, revision and achievements are updated. Idempotent on clientCompletionId.")
    @PostMapping("/lessons/{id}/complete")
    fun complete(@PathVariable id: UUID, @Valid @RequestBody request: CompletionRequest) = completions.completeLesson(CurrentUser.id(), id, request)

    @Operation(summary = "Finish a practice session built by GET /api/practice/session")
    @PostMapping("/practice/complete")
    fun completePractice(@Valid @RequestBody request: CompletionRequest) = completions.completePractice(CurrentUser.id(), request)
}
