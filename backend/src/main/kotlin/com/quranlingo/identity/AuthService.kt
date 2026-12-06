package com.quranlingo.identity

import com.quranlingo.shared.ApiException
import com.quranlingo.shared.RateLimiter
import org.springframework.dao.DuplicateKeyException
import org.springframework.jdbc.core.JdbcTemplate
import org.springframework.security.crypto.password.PasswordEncoder
import org.springframework.stereotype.Service
import org.springframework.transaction.annotation.Transactional
import java.security.SecureRandom
import java.sql.Timestamp
import java.time.Clock
import java.time.Duration
import java.time.ZoneId
import java.util.UUID

@Service
class AuthService(
    private val jdbc: JdbcTemplate,
    private val passwords: PasswordEncoder,
    private val tokens: TokenService,
    private val mailer: Mailer,
    private val limiter: RateLimiter,
    private val properties: SecurityProperties,
    private val clock: Clock,
) {
    private val random = SecureRandom()

    // The hash of a random password nobody knows: checked when an email has no account, so that failure takes as long as a real one.
    private val dummyHash: String by lazy { passwords.encode(UUID.randomUUID().toString()) }

    @Transactional
    fun register(email: String, password: String, displayName: String, timeZone: String?, address: String): Session {
        limiter.check("register:$address", 10, Duration.ofHours(1))
        val normalised = email.trim().lowercase()
        checkPassword(password)
        val id = try {
            jdbc.queryForObject(
                "insert into app_user (email, password_hash) values (?, ?) returning id",
                UUID::class.java, normalised, passwords.encode(password),
            )!!
        } catch (e: DuplicateKeyException) {
            throw ApiException.conflict("email_taken", "There's already an account with that email. Try signing in instead.")
        }
        jdbc.update(
            "insert into user_profile (user_id, display_name, time_zone) values (?, ?, ?)",
            id, displayName.trim(), validZone(timeZone),
        )
        return tokens.issue(id, "LEARNER")
    }

    /**
     * Five wrong passwords lock the account for fifteen minutes, and every address is limited too, so neither one
     * account nor many can be guessed at speed. Both failures give the same message: it never says which emails exist.
     */
    @Transactional(noRollbackFor = [ApiException::class])
    fun login(email: String, password: String, address: String): Session {
        limiter.check("login:$address", 30, Duration.ofMinutes(15))
        val user = jdbc.query(
            "select id, password_hash, role, failed_logins, locked_until from app_user where lower(email) = lower(?)",
            { rs, _ -> LoginRow(rs.getObject(1, UUID::class.java), rs.getString(2), rs.getString(3), rs.getInt(4), rs.getTimestamp(5)?.toInstant()) },
            email.trim(),
        ).firstOrNull()
        if (user == null) {
            // Spend about as long as a real check, so the response time doesn't reveal whether the email exists.
            passwords.matches(password, dummyHash)
            throw wrongCredentials()
        }
        if (user.lockedUntil != null && user.lockedUntil.isAfter(clock.instant())) {
            throw ApiException(org.springframework.http.HttpStatus.LOCKED, "locked", "Too many wrong passwords. Please wait 15 minutes, or reset your password.")
        }
        if (!passwords.matches(password, user.passwordHash)) {
            val failed = user.failedLogins + 1
            val lock = if (failed >= properties.maxFailedLogins) Timestamp.from(clock.instant().plus(properties.lockoutDuration)) else null
            jdbc.update("update app_user set failed_logins = ?, locked_until = ? where id = ?", if (lock != null) 0 else failed, lock, user.id)
            throw wrongCredentials()
        }
        jdbc.update("update app_user set failed_logins = 0, locked_until = null, last_seen_at = now() where id = ?", user.id)
        return tokens.issue(user.id, user.role)
    }

    /** Always answers the same way, whether or not the email has an account. */
    @Transactional
    fun forgotPassword(email: String, address: String) {
        limiter.check("forgot:$address", 10, Duration.ofHours(1))
        limiter.check("forgot:${email.trim().lowercase()}", 3, Duration.ofHours(1))
        val userId = jdbc.query("select id from app_user where lower(email) = lower(?)", { rs, _ -> rs.getObject(1, UUID::class.java) }, email.trim())
            .firstOrNull() ?: return
        val code = (0 until 6).map { random.nextInt(10) }.joinToString("")
        jdbc.update("update password_reset set used_at = now() where user_id = ? and used_at is null", userId)
        jdbc.update(
            "insert into password_reset (user_id, code_hash, expires_at) values (?, ?, ?)",
            userId, passwords.encode(code), Timestamp.from(clock.instant().plus(RESET_CODE_TTL)),
        )
        mailer.send(
            email.trim(),
            "Your QuranLingo password reset code",
            "Assalamu alaikum,\n\nYour code to reset your QuranLingo password is $code. It works for 30 minutes.\n\n" +
                "If you didn't ask to reset your password, you can ignore this email: your password hasn't changed.",
        )
    }

    /** Checks the code, sets the new password, and signs every device out: whoever had the old password no longer does. */
    @Transactional(noRollbackFor = [ApiException::class])
    fun resetPassword(email: String, code: String, newPassword: String, address: String): Session {
        limiter.check("reset:$address", 20, Duration.ofHours(1))
        checkPassword(newPassword)
        val invalid = ApiException.badRequest("invalid_code", "That code isn't right, or it has expired. Ask for a new one.")
        val row = jdbc.query(
            """
            select r.id, r.code_hash, r.attempts, u.id, u.role from password_reset r join app_user u on u.id = r.user_id
            where lower(u.email) = lower(?) and r.used_at is null and r.expires_at > now()
            order by r.created_at desc limit 1
            """.trimIndent(),
            { rs, _ -> ResetRow(rs.getObject(1, UUID::class.java), rs.getString(2), rs.getInt(3), rs.getObject(4, UUID::class.java), rs.getString(5)) },
            email.trim(),
        ).firstOrNull() ?: throw invalid
        if (row.attempts >= MAX_RESET_ATTEMPTS) throw invalid
        if (!passwords.matches(code.trim(), row.codeHash)) {
            jdbc.update("update password_reset set attempts = attempts + 1 where id = ?", row.id)
            throw invalid
        }
        jdbc.update("update password_reset set used_at = now() where id = ?", row.id)
        jdbc.update("update app_user set password_hash = ?, failed_logins = 0, locked_until = null where id = ?", passwords.encode(newPassword), row.userId)
        tokens.revokeAll(row.userId)
        return tokens.issue(row.userId, row.role)
    }

    fun checkPassword(password: String) {
        if (password.length < 8) throw ApiException.badRequest("weak_password", "Use at least 8 characters for your password.")
        if (password.length > 128) throw ApiException.badRequest("weak_password", "Use at most 128 characters for your password.")
        if (password.isBlank() || password.all { it == password[0] }) throw ApiException.badRequest("weak_password", "Choose a password that's harder to guess.")
    }

    private fun validZone(zone: String?): String = runCatching { ZoneId.of(zone ?: "UTC").id }.getOrDefault("UTC")

    private fun wrongCredentials() = ApiException.unauthorized("wrong_credentials", "That email and password don't match. Check them and try again.")

    private data class LoginRow(val id: UUID, val passwordHash: String, val role: String, val failedLogins: Int, val lockedUntil: java.time.Instant?)
    private data class ResetRow(val id: UUID, val codeHash: String, val attempts: Int, val userId: UUID, val role: String)

    companion object {
        private val RESET_CODE_TTL: Duration = Duration.ofMinutes(30)
        private const val MAX_RESET_ATTEMPTS = 5
    }
}
