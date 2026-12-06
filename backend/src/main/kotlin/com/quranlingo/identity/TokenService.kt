package com.quranlingo.identity

import com.quranlingo.shared.ApiException
import com.quranlingo.shared.sha256
import org.springframework.jdbc.core.JdbcTemplate
import org.springframework.security.oauth2.jose.jws.MacAlgorithm
import org.springframework.security.oauth2.jwt.JwsHeader
import org.springframework.security.oauth2.jwt.JwtClaimsSet
import org.springframework.security.oauth2.jwt.JwtEncoder
import org.springframework.security.oauth2.jwt.JwtEncoderParameters
import org.springframework.stereotype.Service
import org.springframework.transaction.annotation.Transactional
import java.security.SecureRandom
import java.sql.Timestamp
import java.time.Clock
import java.time.Instant
import java.util.Base64
import java.util.UUID

data class Session(val accessToken: String, val expiresAt: Instant, val refreshToken: String)

/**
 * Short-lived access tokens (signed JWTs, checked without a database read) and long-lived refresh tokens (random,
 * stored only as a hash, and rotated on every use: a refresh token works once).
 */
@Service
class TokenService(
    private val jwt: JwtEncoder,
    private val jdbc: JdbcTemplate,
    private val properties: SecurityProperties,
    private val clock: Clock,
) {
    private val random = SecureRandom()

    @Transactional
    fun issue(userId: UUID, role: String): Session {
        val now = clock.instant()
        val expiresAt = now.plus(properties.accessTokenTtl)
        val claims = JwtClaimsSet.builder()
            .issuer(ISSUER)
            .subject(userId.toString())
            .issuedAt(now)
            .expiresAt(expiresAt)
            .claim("role", role)
            .build()
        val access = jwt.encode(JwtEncoderParameters.from(JwsHeader.with(MacAlgorithm.HS256).build(), claims)).tokenValue
        val refresh = newRefreshToken()
        jdbc.update(
            "insert into refresh_token (user_id, token_hash, expires_at) values (?, ?, ?)",
            userId, sha256(refresh), Timestamp.from(now.plus(properties.refreshTokenTtl)),
        )
        return Session(access, expiresAt, refresh)
    }

    /** Spends [refreshToken] and returns a new session, or refuses if it is unknown, used, revoked or expired. */
    @Transactional
    fun rotate(refreshToken: String): Session {
        val row = jdbc.query(
            """
            update refresh_token set revoked_at = now()
            where token_hash = ? and revoked_at is null and expires_at > now()
            returning user_id
            """.trimIndent(),
            { rs, _ -> rs.getObject(1, UUID::class.java) },
            sha256(refreshToken),
        ).firstOrNull() ?: throw ApiException.unauthorized("session_expired", "Your session has ended. Please sign in again.")
        val role = jdbc.queryForObject("select role from app_user where id = ?", String::class.java, row)
        return issue(row, role!!)
    }

    fun revoke(refreshToken: String) {
        jdbc.update("update refresh_token set revoked_at = now() where token_hash = ? and revoked_at is null", sha256(refreshToken))
    }

    fun revokeAll(userId: UUID) {
        jdbc.update("update refresh_token set revoked_at = now() where user_id = ? and revoked_at is null", userId)
    }

    private fun newRefreshToken(): String = ByteArray(32).also(random::nextBytes).let { Base64.getUrlEncoder().withoutPadding().encodeToString(it) }

    companion object {
        const val ISSUER = "quranlingo"
    }
}
