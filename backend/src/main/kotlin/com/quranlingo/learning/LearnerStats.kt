package com.quranlingo.learning

import com.quranlingo.profile.ProfileService
import org.springframework.jdbc.core.JdbcTemplate
import org.springframework.stereotype.Service
import java.time.Clock
import java.time.LocalDate
import java.util.UUID

data class ChallengeView(val code: String, val title: String, val target: Int, val progress: Int, val completed: Boolean, val bonusXp: Int)
data class DailyGoalView(val day: LocalDate, val goalXp: Int, val earnedXp: Int, val met: Boolean, val challenge: ChallengeView)
data class StreakView(val current: Int, val longest: Int, val learnedToday: Boolean)
data class AchievementView(val code: String, val title: String, val description: String, val icon: String, val earned: Boolean, val earnedAt: java.time.Instant?)

/** Reads a learner's totals: XP, streaks, the day's goal and challenge, achievements and skill labels. */
@Service
class LearnerStats(private val jdbc: JdbcTemplate, private val profiles: ProfileService, private val clock: Clock) {

    fun today(userId: UUID): LocalDate = LocalDate.now(clock.withZone(profiles.zone(userId)))

    fun totalXp(userId: UUID): Int =
        jdbc.queryForObject("select coalesce(sum(amount), 0) from xp_transaction where user_id = ?", Int::class.java, userId)!!

    fun activeDays(userId: UUID): List<LocalDate> =
        jdbc.query("select day from streak_day where user_id = ? and completions > 0", { rs, _ -> rs.getObject(1, LocalDate::class.java) }, userId)

    fun streak(userId: UUID, today: LocalDate = today(userId)): StreakView {
        val days = activeDays(userId)
        return StreakView(Streaks.current(days, today), Streaks.longest(days), today in days)
    }

    /** The day's goal and challenge, creating the day's row the first time it's asked for so the challenge is fixed. */
    fun dailyGoal(userId: UUID, day: LocalDate = today(userId)): DailyGoalView {
        jdbc.update(
            """
            insert into daily_goal (user_id, day, goal_xp, challenge_code)
            select ?, ?, daily_goal_xp, ? from user_profile where user_id = ?
            on conflict (user_id, day) do nothing
            """.trimIndent(),
            userId, day, DailyChallenge.forDay(day).name, userId,
        )
        return jdbc.query(
            """
            select g.goal_xp, coalesce(s.xp, 0), g.met_at is not null, g.challenge_code, g.challenge_completed_at is not null
            from daily_goal g left join streak_day s on s.user_id = g.user_id and s.day = g.day
            where g.user_id = ? and g.day = ?
            """.trimIndent(),
            { rs, _ ->
                val challenge = DailyChallenge.valueOf(rs.getString(4))
                DailyGoalView(day, rs.getInt(1), rs.getInt(2), rs.getBoolean(3),
                    ChallengeView(challenge.name, challenge.title, challenge.target, challengeProgress(userId, day, challenge), rs.getBoolean(5), DailyChallenge.BONUS_XP))
            },
            userId, day,
        ).first()
    }

    fun challengeProgress(userId: UUID, day: LocalDate, challenge: DailyChallenge): Int = when (challenge) {
        DailyChallenge.PERFECT_LESSON -> count("select count(*) from lesson_completion where user_id = ? and local_day = ? and kind = 'LESSON' and mistakes = 0", userId, day)
        DailyChallenge.TWO_LESSONS -> count("select count(*) from lesson_completion where user_id = ? and local_day = ? and kind = 'LESSON'", userId, day)
        DailyChallenge.PRACTICE_SESSION -> count("select count(*) from lesson_completion where user_id = ? and local_day = ? and kind = 'PRACTICE'", userId, day)
    }.coerceAtMost(challenge.target)

    fun achievements(userId: UUID): List<AchievementView> = jdbc.query(
        """
        select a.code, a.title, a.description, a.icon, ua.earned_at
        from achievement a left join user_achievement ua on ua.code = a.code and ua.user_id = ?
        order by a.position
        """.trimIndent(),
        { rs, _ -> AchievementView(rs.getString(1), rs.getString(2), rs.getString(3), rs.getString(4), rs.getTimestamp(5) != null, rs.getTimestamp(5)?.toInstant()) },
        userId,
    )

    /** "letter:ba" → "Bā (ب)". Skills of kinds that later phases add fall back to their key. */
    fun skillLabels(skills: Collection<String>): Map<String, String> {
        val letters = skills.filter { it.startsWith("letter:") }.map { it.removePrefix("letter:") }
        val named = if (letters.isEmpty()) emptyMap() else jdbc.query(
            "select code, name, letter from arabic_letter where code = any(?)",
            { rs, _ -> "letter:${rs.getString(1)}" to "${rs.getString(2)} (${rs.getString(3)})" },
            letters.toTypedArray(),
        ).toMap()
        return skills.associateWith { named[it] ?: it.substringAfter(':') }
    }

    private fun count(sql: String, vararg args: Any): Int = jdbc.queryForObject(sql, Int::class.java, *args)!!
}
