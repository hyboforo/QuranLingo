package com.quranlingo.audio

import com.quranlingo.shared.ApiException
import com.quranlingo.shared.CurrentUser
import com.fasterxml.jackson.databind.ObjectMapper
import io.swagger.v3.oas.annotations.Operation
import io.swagger.v3.oas.annotations.tags.Tag
import jakarta.validation.Valid
import jakarta.validation.constraints.Pattern
import jakarta.validation.constraints.Size
import org.springframework.boot.context.properties.ConfigurationProperties
import org.springframework.context.annotation.Configuration
import org.springframework.http.CacheControl
import org.springframework.jdbc.core.JdbcTemplate
import org.springframework.stereotype.Service
import org.springframework.transaction.annotation.Transactional
import org.springframework.web.bind.annotation.GetMapping
import org.springframework.web.bind.annotation.PathVariable
import org.springframework.web.bind.annotation.PostMapping
import org.springframework.web.bind.annotation.RequestBody
import org.springframework.web.bind.annotation.RequestMapping
import org.springframework.web.bind.annotation.RequestParam
import org.springframework.web.bind.annotation.RestController
import org.springframework.web.servlet.config.annotation.ResourceHandlerRegistry
import org.springframework.web.servlet.config.annotation.WebMvcConfigurer
import java.nio.file.Path
import java.time.Duration
import java.time.Instant
import java.util.UUID

/**
 * Where clips live and who may hear them.
 *
 * [dir] holds the files the import tool writes (`media/audio/<hash>.mp3`), which the API serves at /media/audio.
 * In production, sync that folder to a bucket or CDN and set [baseUrl] to it; the API then only hands out URLs.
 * [allowPlaceholders] lets the stand-in voice play while real recordings are being made. Leave it off in production.
 */
@ConfigurationProperties(prefix = "quranlingo.audio")
data class AudioProperties(
    val dir: String = "../media/audio",
    val baseUrl: String = "",
    val allowPlaceholders: Boolean = false,
)

/** A clip the app may play. [placeholder] clips are shown as such, so nobody mistakes a test voice for a reciter. */
data class AudioView(val code: String, val url: String, val durationMs: Int?, val placeholder: Boolean)

@Configuration
class MediaConfig(private val properties: AudioProperties) : WebMvcConfigurer {
    override fun addResourceHandlers(registry: ResourceHandlerRegistry) {
        // File names are content hashes, so a file never changes: phones and browsers may keep it for good.
        registry.addResourceHandler("/media/audio/**")
            .addResourceLocations(Path.of(properties.dir).toAbsolutePath().normalize().toUri().toString())
            .setCacheControl(CacheControl.maxAge(Duration.ofDays(365)).cachePublic().immutable())
    }
}

@Service
class AudioCatalog(private val jdbc: JdbcTemplate, private val properties: AudioProperties) {

    /** The clips among [codes] that may be played: approved ones, and placeholders where they are allowed. */
    fun playable(codes: Collection<String>): Map<String, AudioView> {
        if (codes.isEmpty()) return emptyMap()
        return jdbc.query(
            """
            select code, storage_key, duration_ms, placeholder from audio_asset
            where code = any(?) and (review_status = 'APPROVED' or (placeholder and ?))
            """.trimIndent(),
            { rs, _ -> rs.getString(1) to AudioView(rs.getString(1), url(rs.getString(2)), rs.getObject(3) as Int?, rs.getBoolean(4)) },
            codes.toTypedArray(), properties.allowPlaceholders,
        ).toMap()
    }

    fun url(storageKey: String): String = "${properties.baseUrl.ifBlank { "/media/audio" }.trimEnd('/')}/$storageKey"
}

// ── Review: a qualified reviewer listens to each clip and approves it or asks for it again ──────────────────────

data class ReviewClip(
    val code: String,
    val kind: String,
    val url: String,
    val spokenText: String?,
    val reciter: String?,
    val license: String,
    val source: String?,
    val durationMs: Int?,
    val placeholder: Boolean,
    val reviewStatus: String,
    val lastReview: ReviewNote?,
)
data class ReviewNote(val reviewer: String, val qualification: String?, val notes: String?, val status: String, val at: Instant)

data class ReviewRequest(
    @field:Pattern(regexp = "APPROVED|CHANGES_REQUESTED") val status: String,
    @field:Size(max = 120) val qualification: String? = null,
    @field:Size(max = 1000) val notes: String? = null,
)

@Service
class AudioReview(private val jdbc: JdbcTemplate, private val catalog: AudioCatalog, private val json: ObjectMapper) {

    fun clips(status: String?): List<ReviewClip> = jdbc.query(
        """
        select a.code, a.kind, a.storage_key, a.spoken_text, a.reciter, a.license, s.title, a.duration_ms, a.placeholder, a.review_status,
               r.reviewer_name, r.qualification, r.notes, r.status, r.reviewed_at
        from audio_asset a
        left join content_source s on s.id = a.source_id
        left join lateral (
            select * from content_review cr where cr.entity_type = 'AUDIO' and cr.entity_id = a.code order by cr.reviewed_at desc limit 1
        ) r on true
        where (?::text is null or a.review_status = ?)
        order by a.review_status <> 'IN_REVIEW', a.kind, a.code
        """.trimIndent(),
        { rs, _ ->
            ReviewClip(
                rs.getString(1), rs.getString(2), catalog.url(rs.getString(3)), rs.getString(4), rs.getString(5), rs.getString(6), rs.getString(7),
                rs.getObject(8) as Int?, rs.getBoolean(9), rs.getString(10),
                rs.getString(11)?.let { ReviewNote(it, rs.getString(12), rs.getString(13), rs.getString(14), rs.getTimestamp(15).toInstant()) },
            )
        },
        status, status,
    )

    @Transactional
    fun review(reviewerId: UUID, code: String, request: ReviewRequest): ReviewClip {
        val placeholder = jdbc.query("select placeholder from audio_asset where code = ? for update", { rs, _ -> rs.getBoolean(1) }, code)
            .firstOrNull() ?: throw ApiException.notFound("Clip")
        if (placeholder && request.status == "APPROVED") {
            throw ApiException.conflict("placeholder", "This is a placeholder voice. Replace it with a real recording before approving it.")
        }
        val name = jdbc.queryForObject("select display_name from user_profile where user_id = ?", String::class.java, reviewerId)!!
        jdbc.update("update audio_asset set review_status = ?, updated_at = now() where code = ?", request.status, code)
        jdbc.update(
            "insert into content_review (entity_type, entity_id, status, reviewer_name, qualification, notes) values ('AUDIO', ?, ?, ?, ?, ?)",
            code, request.status, name, request.qualification?.trim()?.ifBlank { null }, request.notes?.trim()?.ifBlank { null },
        )
        jdbc.update(
            "insert into admin_audit (admin_id, action, entity_type, entity_id, details) values (?, 'REVIEW', 'AUDIO', ?, ?::jsonb)",
            reviewerId, code, json.writeValueAsString(mapOf("status" to request.status, "notes" to request.notes)),
        )
        return clips(null).first { it.code == code }
    }
}

@Tag(name = "Review")
@RestController
@RequestMapping("/api/review/audio")
class AudioReviewController(private val review: AudioReview) {

    @Operation(summary = "Clips and their review state, those waiting for review first (reviewers and admins only)")
    @GetMapping
    fun clips(@RequestParam(required = false) @Pattern(regexp = "IN_REVIEW|APPROVED|CHANGES_REQUESTED") status: String?) = review.clips(status)

    @Operation(summary = "Approve a clip, or ask for it to be recorded again. Placeholders can't be approved.")
    @PostMapping("/{code}")
    fun review(@PathVariable code: String, @Valid @RequestBody request: ReviewRequest) = review.review(CurrentUser.id(), code, request)
}
