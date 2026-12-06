package com.quranlingo.profile

import com.quranlingo.shared.ApiException
import com.quranlingo.shared.CurrentUser
import io.swagger.v3.oas.annotations.Operation
import io.swagger.v3.oas.annotations.tags.Tag
import jakarta.validation.Valid
import jakarta.validation.constraints.NotBlank
import jakarta.validation.constraints.Pattern
import jakarta.validation.constraints.Size
import org.springframework.http.HttpStatus
import org.springframework.jdbc.core.JdbcTemplate
import org.springframework.security.crypto.password.PasswordEncoder
import org.springframework.stereotype.Service
import org.springframework.transaction.annotation.Transactional
import org.springframework.web.bind.annotation.DeleteMapping
import org.springframework.web.bind.annotation.GetMapping
import org.springframework.web.bind.annotation.PatchMapping
import org.springframework.web.bind.annotation.RequestBody
import org.springframework.web.bind.annotation.RequestMapping
import org.springframework.web.bind.annotation.ResponseStatus
import org.springframework.web.bind.annotation.RestController
import java.time.LocalTime
import java.time.ZoneId
import java.util.UUID

data class ProfileView(
    val id: UUID,
    val email: String,
    val displayName: String,
    val role: String,
    val dailyGoalXp: Int,
    val timeZone: String,
    val remindersEnabled: Boolean,
    val reminderTime: String,
    val reminderFrequency: String,
    val showTransliteration: Boolean,
)

/** Only the fields sent change. */
data class UpdateProfileRequest(
    @field:Size(min = 1, max = 60) val displayName: String? = null,
    val dailyGoalXp: Int? = null,
    @field:Size(max = 64) val timeZone: String? = null,
    val remindersEnabled: Boolean? = null,
    @field:Pattern(regexp = "([01]\\d|2[0-3]):[0-5]\\d", message = "must be a time like 19:00") val reminderTime: String? = null,
    @field:Pattern(regexp = "DAILY|FEW_PER_WEEK|OFF") val reminderFrequency: String? = null,
    val showTransliteration: Boolean? = null,
)

data class DeleteAccountRequest(@field:NotBlank val password: String)

@Service
class ProfileService(private val jdbc: JdbcTemplate, private val passwords: PasswordEncoder) {

    fun get(userId: UUID): ProfileView = jdbc.query(
        """
        select u.id, u.email, p.display_name, u.role, p.daily_goal_xp, p.time_zone, p.reminders_enabled, p.reminder_time,
               p.reminder_frequency, p.show_transliteration
        from app_user u join user_profile p on p.user_id = u.id where u.id = ?
        """.trimIndent(),
        { rs, _ ->
            ProfileView(
                rs.getObject(1, UUID::class.java), rs.getString(2), rs.getString(3), rs.getString(4), rs.getInt(5), rs.getString(6),
                rs.getBoolean(7), rs.getObject(8, LocalTime::class.java).toString(), rs.getString(9), rs.getBoolean(10),
            )
        },
        userId,
    ).firstOrNull() ?: throw ApiException.notFound("Account")

    /** The learner's own time zone: what decides when their day, and so their streak, turns over. */
    fun zone(userId: UUID): ZoneId =
        jdbc.query("select time_zone from user_profile where user_id = ?", { rs, _ -> rs.getString(1) }, userId).firstOrNull()
            ?.let { runCatching { ZoneId.of(it) }.getOrNull() } ?: ZoneId.of("UTC")

    @Transactional
    fun update(userId: UUID, r: UpdateProfileRequest): ProfileView {
        if (r.dailyGoalXp != null && r.dailyGoalXp !in DAILY_GOALS) throw ApiException.badRequest("invalid_goal", "Choose a daily goal of 10, 20, 30 or 50 XP.")
        val zone = r.timeZone?.let { runCatching { ZoneId.of(it).id }.getOrElse { throw ApiException.badRequest("invalid_time_zone", "That time zone isn't recognised.") } }
        jdbc.update(
            """
            update user_profile set
                display_name = coalesce(?, display_name),
                daily_goal_xp = coalesce(?, daily_goal_xp),
                time_zone = coalesce(?, time_zone),
                reminders_enabled = coalesce(?, reminders_enabled),
                reminder_time = coalesce(?::time, reminder_time),
                reminder_frequency = coalesce(?, reminder_frequency),
                show_transliteration = coalesce(?, show_transliteration),
                updated_at = now()
            where user_id = ?
            """.trimIndent(),
            r.displayName?.trim(), r.dailyGoalXp, zone, r.remindersEnabled, r.reminderTime, r.reminderFrequency, r.showTransliteration, userId,
        )
        // Today's goal follows the change; earlier days keep the goal they had.
        if (r.dailyGoalXp != null) {
            jdbc.update(
                "update daily_goal set goal_xp = ?, met_at = case when met_at is null and coalesce((select xp from streak_day s where s.user_id = daily_goal.user_id and s.day = daily_goal.day), 0) >= ? then now() else met_at end where user_id = ? and day = (now() at time zone ?)::date",
                r.dailyGoalXp, r.dailyGoalXp, userId, zone(userId).id,
            )
        }
        return get(userId)
    }

    /** Deletes the account and everything learned with it: the foreign keys cascade. It can't be undone. */
    @Transactional
    fun delete(userId: UUID, password: String) {
        val hash = jdbc.queryForObject("select password_hash from app_user where id = ?", String::class.java, userId)
        if (!passwords.matches(password, hash)) throw ApiException.badRequest("wrong_password", "That password isn't right.")
        jdbc.update("delete from app_user where id = ?", userId)
    }

    companion object {
        val DAILY_GOALS = setOf(10, 20, 30, 50)
    }
}

@Tag(name = "Profile")
@RestController
@RequestMapping("/api/me")
class ProfileController(private val profiles: ProfileService) {

    @Operation(summary = "The signed-in learner's profile and preferences")
    @GetMapping
    fun get() = profiles.get(CurrentUser.id())

    @Operation(summary = "Change name, daily goal, time zone or reminder preferences")
    @PatchMapping
    fun update(@Valid @RequestBody r: UpdateProfileRequest) = profiles.update(CurrentUser.id(), r)

    @Operation(summary = "Delete the account and all progress, confirmed with the password")
    @DeleteMapping
    @ResponseStatus(HttpStatus.NO_CONTENT)
    fun delete(@Valid @RequestBody r: DeleteAccountRequest) = profiles.delete(CurrentUser.id(), r.password)
}
