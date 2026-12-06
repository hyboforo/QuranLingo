package com.quranlingo.practice

import com.quranlingo.curriculum.Curriculum
import com.quranlingo.curriculum.ExerciseView
import com.quranlingo.learning.LearnerStats
import com.quranlingo.shared.ApiException
import com.quranlingo.shared.CurrentUser
import io.swagger.v3.oas.annotations.Operation
import io.swagger.v3.oas.annotations.tags.Tag
import org.springframework.jdbc.core.JdbcTemplate
import org.springframework.stereotype.Service
import org.springframework.web.bind.annotation.GetMapping
import org.springframework.web.bind.annotation.RequestMapping
import org.springframework.web.bind.annotation.RestController
import java.util.UUID

data class RevisionItem(val skill: String, val label: String, val accuracy: Double?, val due: Boolean)
data class PracticeSession(val focus: List<RevisionItem>, val exercises: List<ExerciseView>)

/**
 * Practice mixes exercises from finished lessons, weighted to what the learner needs: skills due for revision first,
 * then the ones they get wrong most, then anything else they've learned.
 */
@Service
class PracticeService(private val jdbc: JdbcTemplate, private val curriculum: Curriculum, private val stats: LearnerStats) {

    fun session(userId: UUID, size: Int = 8): PracticeSession {
        val finished = curriculum.progress(userId).filterValues { it.timesCompleted > 0 }.keys
        val pool = curriculum.exercises(finished).values.flatten().filter { it.type != "TEACH" }
        if (pool.isEmpty()) throw ApiException.conflict("nothing_to_practise", "Finish your first lesson, and its letters will be here to practise.")

        val focus = needsRevision(userId, limit = 6)
        val priority = focus.map { it.skill }.withIndex().associate { (i, s) -> s to i }
        val chosen = pool.shuffled()
            .sortedBy { e -> e.skills.minOfOrNull { priority[it] ?: Int.MAX_VALUE } ?: Int.MAX_VALUE }
            .distinctBy { it.skills.firstOrNull() to it.type }
            .take(size)
            .let { if (it.size < minOf(size, pool.size)) (it + pool.shuffled().filter { e -> e !in it }).take(size) else it }
            .shuffled()
        return PracticeSession(focus, chosen)
    }

    /** Skills due for revision, then skills answered right less than 70% of the time (after at least 3 tries). */
    fun needsRevision(userId: UUID, limit: Int): List<RevisionItem> {
        val rows = jdbc.query(
            """
            select s.skill, s.correct::numeric / nullif(s.attempts, 0), coalesce(r.due_at <= now(), false) as due
            from user_skill s left join revision_schedule r on r.user_id = s.user_id and r.item = s.skill
            where s.user_id = ? and (r.due_at <= now() or (s.attempts >= 3 and s.correct::numeric / s.attempts < 0.7))
            order by due desc, s.correct::numeric / nullif(s.attempts, 0) asc, r.due_at asc
            limit ?
            """.trimIndent(),
            { rs, _ -> Triple(rs.getString(1), rs.getBigDecimal(2)?.toDouble(), rs.getBoolean(3)) },
            userId, limit,
        )
        val labels = stats.skillLabels(rows.map { it.first })
        return rows.map { (skill, accuracy, due) -> RevisionItem(skill, labels.getValue(skill), accuracy, due) }
    }
}

@Tag(name = "Learning")
@RestController
@RequestMapping("/api/practice")
class PracticeController(private val practice: PracticeService) {

    @Operation(summary = "A practice session of up to 8 exercises from finished lessons, weighted to what's due for revision")
    @GetMapping("/session")
    fun session() = practice.session(CurrentUser.id())
}
