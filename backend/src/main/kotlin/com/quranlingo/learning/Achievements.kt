package com.quranlingo.learning

import org.springframework.jdbc.core.JdbcTemplate
import org.springframework.stereotype.Service
import java.util.UUID

data class EarnedAchievement(val code: String, val title: String, val description: String, val icon: String)

/**
 * Awards achievements whose criteria a learner now meets. Each criterion is a count read from the learner's own
 * records, so an achievement can't be earned twice and nothing is awarded for anything but learning.
 *
 * Criteria for features later phases bring (surahs, vocabulary, recitation) are defined in the content but not
 * counted yet: those achievements show as not yet earned until their phase.
 */
@Service
class AchievementService(private val jdbc: JdbcTemplate, private val stats: LearnerStats) {

    fun award(userId: UUID): List<EarnedAchievement> {
        val pending = jdbc.query(
            """
            select a.code, a.title, a.description, a.icon, a.criteria_type, a.threshold, a.criteria_ref
            from achievement a where not exists (select 1 from user_achievement ua where ua.user_id = ? and ua.code = a.code)
            order by a.position
            """.trimIndent(),
            { rs, _ -> Pending(EarnedAchievement(rs.getString(1), rs.getString(2), rs.getString(3), rs.getString(4)), rs.getString(5), rs.getInt(6), rs.getString(7)) },
            userId,
        )
        if (pending.isEmpty()) return emptyList()
        val streak by lazy { stats.streak(userId) }
        return pending.filter { p ->
            val met = when (p.criteria) {
                "LESSONS_COMPLETED" -> count("select count(*) from user_lesson_progress where user_id = ? and times_completed > 0", userId) >= p.threshold
                "PERFECT_LESSONS" -> count("select count(*) from lesson_completion where user_id = ? and kind = 'LESSON' and mistakes = 0", userId) >= p.threshold
                "PRACTICE_SESSIONS" -> count("select count(*) from lesson_completion where user_id = ? and kind = 'PRACTICE'", userId) >= p.threshold
                "TOTAL_XP" -> stats.totalXp(userId) >= p.threshold
                "STREAK_DAYS" -> streak.current >= p.threshold
                "UNIT_COMPLETED" -> p.ref != null && unitCompleted(userId, p.ref)
                else -> false
            }
            met && jdbc.update("insert into user_achievement (user_id, code) values (?, ?) on conflict do nothing", userId, p.achievement.code) == 1
        }.map { it.achievement }
    }

    private fun unitCompleted(userId: UUID, unitSlug: String): Boolean {
        val (total, done) = jdbc.queryForObject(
            """
            select count(*), count(p.lesson_id) filter (where p.times_completed > 0)
            from lesson l join unit u on u.id = l.unit_id
            left join user_lesson_progress p on p.lesson_id = l.id and p.user_id = ?
            where u.slug = ? and l.published
            """.trimIndent(),
            { rs, _ -> rs.getInt(1) to rs.getInt(2) }, userId, unitSlug,
        )!!
        return total > 0 && done == total
    }

    private fun count(sql: String, vararg args: Any): Int = jdbc.queryForObject(sql, Int::class.java, *args)!!

    private data class Pending(val achievement: EarnedAchievement, val criteria: String, val threshold: Int, val ref: String?)
}
