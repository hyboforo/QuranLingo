package com.quranlingo.progress

import com.quranlingo.curriculum.Curriculum
import com.quranlingo.curriculum.LessonState
import com.quranlingo.learning.AchievementView
import com.quranlingo.learning.DailyGoalView
import com.quranlingo.learning.LearnerStats
import com.quranlingo.learning.LevelView
import com.quranlingo.learning.Levels
import com.quranlingo.learning.StreakView
import com.quranlingo.practice.PracticeService
import com.quranlingo.practice.RevisionItem
import com.quranlingo.profile.ProfileService
import com.quranlingo.shared.CurrentUser
import io.swagger.v3.oas.annotations.Operation
import io.swagger.v3.oas.annotations.tags.Tag
import org.springframework.jdbc.core.JdbcTemplate
import org.springframework.stereotype.Service
import org.springframework.web.bind.annotation.GetMapping
import org.springframework.web.bind.annotation.RequestMapping
import org.springframework.web.bind.annotation.RestController
import java.time.LocalDate
import java.time.LocalTime
import java.util.UUID

data class ContinueLesson(val id: UUID, val title: String, val unitTitle: String, val description: String?, val firstTime: Boolean)

data class HomeView(
    val displayName: String,
    /** Morning, afternoon or evening in the learner's own time zone. */
    val partOfDay: String,
    val streak: StreakView,
    val dailyGoal: DailyGoalView,
    val totalXp: Int,
    val level: LevelView,
    /** Null once every released lesson is finished. */
    val continueLesson: ContinueLesson?,
    val revision: List<RevisionItem>,
    val canPractise: Boolean,
)

data class DayActivity(val day: LocalDate, val xp: Int, val goalXp: Int?, val goalMet: Boolean)

data class ProgressView(
    val totalXp: Int,
    val level: LevelView,
    val streak: StreakView,
    val lessonsCompleted: Int,
    val lessonsAvailable: Int,
    val unitsCompleted: Int,
    val unitsAvailable: Int,
    val lettersMastered: Int,
    val lettersTotal: Int,
    /** Phase 3 counts these; until then they are 0, and the app says what's coming. */
    val wordsLearned: Int,
    val surahsStudied: Int,
    val versesMemorised: Int,
    val readingLevel: String,
    val practiceSessions: Int,
    val weeklyActivity: List<DayActivity>,
    /** Of the last 30 days, the share whose goal was met. */
    val goalCompletionRate: Double,
    val needsRevision: List<RevisionItem>,
    val achievements: List<AchievementView>,
)

@Service
class ProgressService(
    private val jdbc: JdbcTemplate,
    private val curriculum: Curriculum,
    private val stats: LearnerStats,
    private val practice: PracticeService,
    private val profiles: ProfileService,
) {
    fun home(userId: UUID): HomeView {
        val profile = profiles.get(userId)
        val today = stats.today(userId)
        val hour = LocalTime.now(java.time.Clock.system(profiles.zone(userId))).hour
        val path = curriculum.path(userId, curriculum.defaultCourseSlug())
        val next = path.units.firstNotNullOfOrNull { u -> u.lessons.firstOrNull { it.current }?.let { u to it } }
        val total = stats.totalXp(userId)
        return HomeView(
            displayName = profile.displayName,
            partOfDay = when (hour) { in 4..11 -> "morning"; in 12..16 -> "afternoon"; else -> "evening" },
            streak = stats.streak(userId, today),
            dailyGoal = stats.dailyGoal(userId, today),
            totalXp = total,
            level = Levels.of(total),
            continueLesson = next?.let { (unit, lesson) -> ContinueLesson(lesson.id, lesson.title, unit.title, lesson.description, lesson.timesCompleted == 0) },
            revision = practice.needsRevision(userId, limit = 3),
            canPractise = path.units.any { u -> u.lessons.any { it.state == LessonState.COMPLETED } },
        )
    }

    fun progress(userId: UUID): ProgressView {
        val today = stats.today(userId)
        val path = curriculum.path(userId, curriculum.defaultCourseSlug())
        val released = path.units.filter { it.available }
        val total = stats.totalXp(userId)
        val lettersTotal = jdbc.queryForObject("select count(*) from arabic_letter", Int::class.java)!!
        // A letter is mastered after at least 3 right answers, at 80% or better.
        val lettersMastered = jdbc.queryForObject(
            "select count(*) from user_skill where user_id = ? and skill like 'letter:%' and correct >= 3 and correct::numeric / attempts >= 0.8",
            Int::class.java, userId,
        )!!
        val activity = jdbc.query(
            """
            select d::date, coalesce(s.xp, 0), g.goal_xp, g.met_at is not null
            from generate_series(?::date - 6, ?::date, interval '1 day') d
            left join streak_day s on s.user_id = ? and s.day = d::date
            left join daily_goal g on g.user_id = ? and g.day = d::date
            order by d
            """.trimIndent(),
            { rs, _ -> DayActivity(rs.getObject(1, LocalDate::class.java), rs.getInt(2), rs.getObject(3) as Int?, rs.getBoolean(4)) },
            today, today, userId, userId,
        )
        val goalsMet = jdbc.queryForObject(
            "select count(*) from daily_goal where user_id = ? and day > ?::date - 30 and day <= ? and met_at is not null", Int::class.java, userId, today, today,
        )!!
        val unitsCompleted = released.count { it.completedLessons == it.totalLessons }
        val alphabetDone = path.units.firstOrNull { it.slug == "arabic-alphabet" }?.let { it.available && it.completedLessons == it.totalLessons } ?: false
        val lessonsCompleted = released.sumOf { it.completedLessons }
        return ProgressView(
            totalXp = total,
            level = Levels.of(total),
            streak = stats.streak(userId, today),
            lessonsCompleted = lessonsCompleted,
            lessonsAvailable = released.sumOf { it.totalLessons },
            unitsCompleted = unitsCompleted,
            unitsAvailable = released.size,
            lettersMastered = lettersMastered,
            lettersTotal = lettersTotal,
            wordsLearned = 0,
            surahsStudied = 0,
            versesMemorised = 0,
            readingLevel = when {
                alphabetDone -> "Knows the Arabic alphabet"
                lessonsCompleted > 0 -> "Learning the Arabic alphabet"
                else -> "Just starting"
            },
            practiceSessions = jdbc.queryForObject("select count(*) from lesson_completion where user_id = ? and kind = 'PRACTICE'", Int::class.java, userId)!!,
            weeklyActivity = activity,
            goalCompletionRate = goalsMet / 30.0,
            needsRevision = practice.needsRevision(userId, limit = 6),
            achievements = stats.achievements(userId),
        )
    }
}

@Tag(name = "Progress")
@RestController
@RequestMapping("/api/me")
class ProgressController(private val progress: ProgressService, private val stats: LearnerStats) {

    @Operation(summary = "Everything the Learn screen needs: streak, daily goal and challenge, XP and level, the lesson to continue, revision")
    @GetMapping("/home")
    fun home() = progress.home(CurrentUser.id())

    @Operation(summary = "The progress dashboard: totals, mastery, weekly activity, revision needs and achievements")
    @GetMapping("/progress")
    fun progress() = progress.progress(CurrentUser.id())

    @Operation(summary = "Every achievement, earned or not")
    @GetMapping("/achievements")
    fun achievements() = stats.achievements(CurrentUser.id())
}
