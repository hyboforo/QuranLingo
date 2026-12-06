package com.quranlingo.curriculum

import com.fasterxml.jackson.databind.JsonNode
import com.fasterxml.jackson.databind.ObjectMapper
import com.quranlingo.audio.AudioCatalog
import com.quranlingo.audio.AudioView
import com.quranlingo.learning.OptionRow
import com.quranlingo.shared.ApiException
import com.quranlingo.shared.CurrentUser
import io.swagger.v3.oas.annotations.Operation
import io.swagger.v3.oas.annotations.tags.Tag
import org.springframework.jdbc.core.JdbcTemplate
import org.springframework.stereotype.Service
import org.springframework.web.bind.annotation.GetMapping
import org.springframework.web.bind.annotation.PathVariable
import org.springframework.web.bind.annotation.RequestMapping
import org.springframework.web.bind.annotation.RestController
import java.time.Instant
import java.util.UUID

data class CourseSummary(val slug: String, val title: String, val description: String?)

enum class LessonState { LOCKED, AVAILABLE, COMPLETED }

data class LessonNode(
    val id: UUID,
    val slug: String,
    val title: String,
    val description: String?,
    val kind: String,
    val xpReward: Int,
    val state: LessonState,
    /** The lesson "Continue" opens: the first one available and not yet done. */
    val current: Boolean,
    val timesCompleted: Int,
    val bestAccuracy: Double,
)

data class UnitNode(
    val slug: String,
    val position: Int,
    val title: String,
    val description: String?,
    val phase: Int,
    /** False while the unit's lessons haven't been released yet: the path shows it as coming. */
    val available: Boolean,
    val completedLessons: Int,
    val totalLessons: Int,
    val lessons: List<LessonNode>,
)

data class LearningPath(val course: CourseSummary, val units: List<UnitNode>)

data class OptionView(val id: String, val label: String?, val arabic: String?, val correct: Boolean, val matchKey: String?)
data class ExerciseView(
    val id: UUID,
    val type: String,
    val prompt: JsonNode,
    val explanation: String?,
    val skills: List<String>,
    val options: List<OptionView>,
    /** The clip the prompt plays, when one may be played; listening exercises without one are left out. */
    val audio: AudioView? = null,
)

data class LessonView(
    val id: UUID,
    val slug: String,
    val title: String,
    val description: String?,
    val kind: String,
    val xpReward: Int,
    val contentVersion: Int,
    /** IN_REVIEW: the app notes that a qualified teacher hasn't approved the explanations yet. */
    val reviewStatus: String,
    val unitTitle: String,
    val timesCompleted: Int,
    val exercises: List<ExerciseView>,
)

data class LessonRow(
    val id: UUID,
    val unitId: UUID,
    val slug: String,
    val title: String,
    val description: String?,
    val kind: String,
    val xpReward: Int,
)

data class ProgressRow(val timesCompleted: Int, val bestAccuracy: Double, val lastCompletedAt: Instant?)

/**
 * The curriculum as a learner sees it. Lessons unlock strictly in order across the whole course: the first is open,
 * and each one after opens when the one before it is finished.
 */
@Service
class Curriculum(private val jdbc: JdbcTemplate, private val json: ObjectMapper, private val audio: AudioCatalog) {

    fun courses(): List<CourseSummary> = jdbc.query(
        "select slug, title, description from course where published order by position",
        { rs, _ -> CourseSummary(rs.getString(1), rs.getString(2), rs.getString(3)) },
    )

    fun defaultCourseSlug(): String = courses().firstOrNull()?.slug ?: throw ApiException.notFound("Course")

    fun path(userId: UUID, courseSlug: String): LearningPath {
        val course = jdbc.query(
            "select id, slug, title, description from course where slug = ? and published",
            { rs, _ -> rs.getObject(1, UUID::class.java) to CourseSummary(rs.getString(2), rs.getString(3), rs.getString(4)) },
            courseSlug,
        ).firstOrNull() ?: throw ApiException.notFound("Course")
        val units = jdbc.query(
            "select id, slug, position, title, description, phase from unit where course_id = ? and published order by position",
            { rs, _ -> UnitRow(rs.getObject(1, UUID::class.java), rs.getString(2), rs.getInt(3), rs.getString(4), rs.getString(5), rs.getInt(6)) },
            course.first,
        )
        val lessons = orderedLessons(course.first)
        val states = states(userId, lessons)
        val currentId = lessons.firstOrNull { states[it.id]?.first == LessonState.AVAILABLE }?.id
        return LearningPath(
            course.second,
            units.map { u ->
                val inUnit = lessons.filter { it.unitId == u.id }
                val nodes = inUnit.map { l ->
                    val (state, progress) = states.getValue(l.id)
                    LessonNode(l.id, l.slug, l.title, l.description, l.kind, l.xpReward, state, l.id == currentId,
                        progress?.timesCompleted ?: 0, progress?.bestAccuracy ?: 0.0)
                }
                UnitNode(u.slug, u.position, u.title, u.description, u.phase, nodes.isNotEmpty(),
                    nodes.count { it.state == LessonState.COMPLETED }, nodes.size, nodes)
            },
        )
    }

    /** Every published lesson of [courseId] in learning order: by unit, then by position in the unit. */
    fun orderedLessons(courseId: UUID): List<LessonRow> = jdbc.query(
        """
        select l.id, l.unit_id, l.slug, l.title, l.description, l.kind, l.xp_reward
        from lesson l join unit u on u.id = l.unit_id
        where u.course_id = ? and u.published and l.published
        order by u.position, l.position
        """.trimIndent(),
        { rs, _ -> LessonRow(rs.getObject(1, UUID::class.java), rs.getObject(2, UUID::class.java), rs.getString(3), rs.getString(4), rs.getString(5), rs.getString(6), rs.getInt(7)) },
        courseId,
    )

    fun progress(userId: UUID): Map<UUID, ProgressRow> = jdbc.query(
        "select lesson_id, times_completed, best_accuracy, last_completed_at from user_lesson_progress where user_id = ?",
        { rs, _ -> rs.getObject(1, UUID::class.java) to ProgressRow(rs.getInt(2), rs.getBigDecimal(3).toDouble(), rs.getTimestamp(4)?.toInstant()) },
        userId,
    ).toMap()

    private fun states(userId: UUID, lessons: List<LessonRow>): Map<UUID, Pair<LessonState, ProgressRow?>> {
        val progress = progress(userId)
        var previousDone = true
        return lessons.associate { l ->
            val p = progress[l.id]
            val done = (p?.timesCompleted ?: 0) > 0
            val state = when {
                done -> LessonState.COMPLETED
                previousDone -> LessonState.AVAILABLE
                else -> LessonState.LOCKED
            }
            previousDone = done
            l.id to (state to p)
        }
    }

    /** Refuses a lesson that isn't open to this learner yet. */
    fun requireOpen(userId: UUID, lessonId: UUID) {
        val courseId = jdbc.query(
            "select u.course_id from lesson l join unit u on u.id = l.unit_id where l.id = ? and l.published and u.published",
            { rs, _ -> rs.getObject(1, UUID::class.java) }, lessonId,
        ).firstOrNull() ?: throw ApiException.notFound("Lesson")
        val state = states(userId, orderedLessons(courseId))[lessonId]?.first ?: throw ApiException.notFound("Lesson")
        if (state == LessonState.LOCKED) throw ApiException.conflict("lesson_locked", "Finish the lessons before this one to open it.")
    }

    fun lesson(userId: UUID, lessonId: UUID): LessonView {
        requireOpen(userId, lessonId)
        val lesson = jdbc.query(
            """
            select l.id, l.slug, l.title, l.description, l.kind, l.xp_reward, l.content_version, l.review_status, u.title,
                   coalesce(p.times_completed, 0)
            from lesson l join unit u on u.id = l.unit_id
            left join user_lesson_progress p on p.lesson_id = l.id and p.user_id = ?
            where l.id = ?
            """.trimIndent(),
            { rs, _ ->
                LessonView(rs.getObject(1, UUID::class.java), rs.getString(2), rs.getString(3), rs.getString(4), rs.getString(5), rs.getInt(6),
                    rs.getInt(7), rs.getString(8), rs.getString(9), rs.getInt(10), emptyList())
            },
            userId, lessonId,
        ).firstOrNull() ?: throw ApiException.notFound("Lesson")
        return lesson.copy(exercises = exercises(listOf(lessonId)).values.flatten())
    }

    /** The live exercises of [lessonIds], in order, each with its options. */
    fun exercises(lessonIds: Collection<UUID>): Map<UUID, List<ExerciseView>> {
        if (lessonIds.isEmpty()) return emptyMap()
        val ids = lessonIds.toTypedArray()
        val options = jdbc.query(
            """
            select o.exercise_id, o.id, o.position, o.label, o.arabic, o.is_correct, o.match_key
            from exercise_option o join exercise e on e.id = o.exercise_id
            where e.lesson_id = any(?) and not e.retired order by o.exercise_id, o.position
            """.trimIndent(),
            { rs, _ -> rs.getObject(1, UUID::class.java) to OptionView(rs.getString(2), rs.getString(4), rs.getString(5), rs.getBoolean(6), rs.getString(7)) },
            ids,
        ).groupBy({ it.first }, { it.second })
        val rows = jdbc.query(
            """
            select e.lesson_id, e.id, e.type, e.prompt::text, e.explanation, e.skills
            from exercise e where e.lesson_id = any(?) and not e.retired order by e.lesson_id, e.position
            """.trimIndent(),
            { rs, _ ->
                val id = rs.getObject(2, UUID::class.java)
                rs.getObject(1, UUID::class.java) to ExerciseView(
                    id, rs.getString(3), json.readTree(rs.getString(4)), rs.getString(5),
                    (rs.getArray(6).array as Array<*>).map { it.toString() }, options[id] ?: emptyList(),
                )
            },
            ids,
        )
        val clips = audio.playable(rows.mapNotNull { (_, e) -> e.prompt["audio"]?.asText() }.toSet())
        return rows
            .map { (lessonId, e) -> lessonId to e.copy(audio = e.prompt["audio"]?.asText()?.let(clips::get)) }
            // A listening exercise is only fair with its clip: until it may be played, the lesson goes without it.
            .filter { (_, e) -> e.type !in NEEDS_AUDIO || e.audio != null }
            .groupBy({ it.first }, { it.second })
    }

    /** The answer key the grader needs: each exercise's type, skills and options. */
    fun answerKey(exerciseIds: Collection<UUID>): Map<UUID, AnswerKey> {
        if (exerciseIds.isEmpty()) return emptyMap()
        val ids = exerciseIds.toTypedArray()
        val options = jdbc.query(
            "select exercise_id, id, position, label, arabic, is_correct, match_key from exercise_option where exercise_id = any(?) order by position",
            { rs, _ -> rs.getObject(1, UUID::class.java) to OptionRow(rs.getString(2), rs.getInt(3), rs.getString(4), rs.getString(5), rs.getBoolean(6), rs.getString(7)) },
            ids,
        ).groupBy({ it.first }, { it.second })
        return jdbc.query(
            "select id, lesson_id, type, skills from exercise where id = any(?) and not retired",
            { rs, _ ->
                val id = rs.getObject(1, UUID::class.java)
                id to AnswerKey(id, rs.getObject(2, UUID::class.java), rs.getString(3), (rs.getArray(4).array as Array<*>).map { it.toString() }, options[id] ?: emptyList())
            },
            ids,
        ).toMap()
    }

    companion object {
        val NEEDS_AUDIO = setOf("LISTEN_SELECT", "LISTEN_REPEAT")
    }

    private data class UnitRow(val id: UUID, val slug: String, val position: Int, val title: String, val description: String?, val phase: Int)
}

data class AnswerKey(val exerciseId: UUID, val lessonId: UUID, val type: String, val skills: List<String>, val options: List<OptionRow>)

@Tag(name = "Curriculum")
@RestController
@RequestMapping("/api")
class CurriculumController(private val curriculum: Curriculum) {

    @Operation(summary = "The published courses")
    @GetMapping("/courses")
    fun courses() = curriculum.courses()

    @Operation(summary = "A course's learning path: units and lessons, each lesson locked, available or completed for this learner")
    @GetMapping("/courses/{slug}/path")
    fun path(@PathVariable slug: String) = curriculum.path(CurrentUser.id(), slug)

    @Operation(summary = "One lesson with its teaching cards and exercises. Locked lessons are refused with 409 lesson_locked.")
    @GetMapping("/lessons/{id}")
    fun lesson(@PathVariable id: UUID) = curriculum.lesson(CurrentUser.id(), id)
}
