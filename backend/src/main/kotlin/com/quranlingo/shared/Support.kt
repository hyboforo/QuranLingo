package com.quranlingo.shared

import org.springframework.security.core.context.SecurityContextHolder
import org.springframework.security.oauth2.jwt.Jwt
import org.springframework.stereotype.Component
import java.security.MessageDigest
import java.time.Clock
import java.time.Duration
import java.time.Instant
import java.util.HexFormat
import java.util.UUID
import java.util.concurrent.ConcurrentHashMap

/** The signed-in learner: the subject of their access token. */
object CurrentUser {
    fun id(): UUID {
        val principal = SecurityContextHolder.getContext().authentication?.principal as? Jwt
            ?: throw ApiException.unauthorized("unauthorized", "You need to sign in.")
        return UUID.fromString(principal.subject)
    }
}

fun sha256(value: String): String = HexFormat.of().formatHex(MessageDigest.getInstance("SHA-256").digest(value.toByteArray()))

/**
 * A fixed-window counter per key ("login:203.0.113.4"). In memory, which is right for one API container: if the API
 * is ever scaled out, move this to Postgres or Redis so the limit holds across instances.
 */
@Component
class RateLimiter(private val clock: Clock) {
    private class Window(val startedAt: Instant, var count: Int)

    private val windows = ConcurrentHashMap<String, Window>()

    /** Counts one try against [key] and refuses once there have been more than [limit] in [window]. */
    fun check(key: String, limit: Int, window: Duration) {
        val now = clock.instant()
        val current = windows.compute(key) { _, w -> if (w == null || w.startedAt.plus(window) <= now) Window(now, 1) else w.apply { count++ } }!!
        if (current.count > limit) throw ApiException.tooManyRequests()
        if (windows.size > 50_000) windows.entries.removeIf { it.value.startedAt.plus(Duration.ofHours(1)) <= now }
    }
}
