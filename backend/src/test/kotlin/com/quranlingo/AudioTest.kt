package com.quranlingo

import com.fasterxml.jackson.databind.JsonNode
import com.fasterxml.jackson.databind.ObjectMapper
import com.quranlingo.audio.AudioCatalog
import com.quranlingo.audio.AudioProperties
import com.quranlingo.content.ContentLoader
import org.junit.jupiter.api.Test
import org.junit.jupiter.api.assertThrows
import org.springframework.beans.factory.annotation.Autowired
import org.springframework.boot.test.autoconfigure.web.servlet.AutoConfigureMockMvc
import org.springframework.boot.test.context.SpringBootTest
import org.springframework.dao.DataIntegrityViolationException
import org.springframework.http.MediaType
import org.springframework.jdbc.core.JdbcTemplate
import org.springframework.test.web.servlet.MockMvc
import org.springframework.test.web.servlet.request.MockHttpServletRequestBuilder
import org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get
import org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post
import java.util.UUID
import kotlin.test.assertEquals
import kotlin.test.assertNotNull
import kotlin.test.assertNull
import kotlin.test.assertTrue

/**
 * The audio pipeline through the API, with the placeholder voice allowed as it is locally: clips reach lessons,
 * files are served, and only a reviewer can approve a clip, never a placeholder.
 */
@SpringBootTest(
    properties = [
        "spring.datasource.url=\${TEST_DB_URL:jdbc:postgresql://localhost:5434/quranlingo_test}",
        "quranlingo.audio.allow-placeholders=true",
    ],
)
@AutoConfigureMockMvc
class AudioTest {
    @Autowired lateinit var mvc: MockMvc
    @Autowired lateinit var json: ObjectMapper
    @Autowired lateinit var jdbc: JdbcTemplate
    @Autowired lateinit var loader: ContentLoader

    private fun call(request: MockHttpServletRequestBuilder, token: String? = null, body: Any? = null, status: Int = 200): JsonNode {
        if (token != null) request.header("Authorization", "Bearer $token")
        if (body != null) request.contentType(MediaType.APPLICATION_JSON).content(json.writeValueAsString(body))
        val response = mvc.perform(request).andReturn().response
        assertEquals(status, response.status, response.contentAsString)
        return if (response.contentAsString.isBlank()) json.nullNode() else json.readTree(response.contentAsString)
    }

    private fun signUp(role: String = "LEARNER"): String {
        val email = "audio-${UUID.randomUUID()}@example.com"
        call(post("/api/auth/register"), body = mapOf("email" to email, "password" to "bismillah-123", "displayName" to "Bilal"), status = 201)
        if (role == "LEARNER") return call(post("/api/auth/login"), body = mapOf("email" to email, "password" to "bismillah-123"))["accessToken"].asText()
        // Roles are given in the database (there is no self-service), and take effect at the next sign-in.
        jdbc.update("update app_user set role = ? where lower(email) = lower(?)", role, email)
        return call(post("/api/auth/login"), body = mapOf("email" to email, "password" to "bismillah-123"))["accessToken"].asText()
    }

    @Test
    fun `with the placeholder voice allowed, lessons carry their clips and listening exercises`() {
        val token = signUp()
        val firstId = call(get("/api/me/home"), token)["continueLesson"]["id"].asText()
        val lesson = call(get("/api/lessons/$firstId"), token)
        val teach = lesson["exercises"].first { it["type"].asText() == "TEACH" }
        assertTrue(teach["audio"]["placeholder"].asBoolean(), "the app is told it's a placeholder, to label it")
        assertTrue(teach["audio"]["url"].asText().matches(Regex("/media/audio/[0-9a-f]{20}\\.mp3")))
        assertEquals(2, lesson["exercises"].count { it["type"].asText() == "LISTEN_SELECT" })
        assertEquals(1, lesson["exercises"].count { it["type"].asText() == "LISTEN_REPEAT" })
        lesson["exercises"].filter { it["type"].asText().startsWith("LISTEN") }.forEach { assertNotNull(it["audio"]?.get("url")) }

        // The file itself: public (an <audio> tag sends no token) and cacheable for good, since its name is its hash.
        val response = mvc.perform(get(teach["audio"]["url"].asText())).andReturn().response
        assertEquals(200, response.status)
        assertEquals("audio/mpeg", response.contentType)
        assertTrue(response.getHeader("Cache-Control")!!.contains("immutable"))
        assertTrue(response.contentAsByteArray.size > 1000)
        assertEquals(404, mvc.perform(get("/media/audio/not-a-clip.mp3")).andReturn().response.status)
    }

    @Test
    fun `a lesson with listening exercises is completed by answering them too`() {
        val token = signUp()
        val firstId = call(get("/api/me/home"), token)["continueLesson"]["id"].asText()
        val lesson = call(get("/api/lessons/$firstId"), token)
        val attempts = lesson["exercises"].filter { it["type"].asText() != "TEACH" }.map { e ->
            val options = e["options"].toList()
            val answer: Any = when (e["type"].asText()) {
                "MULTIPLE_CHOICE", "LISTEN_SELECT" -> mapOf("optionId" to options.first { it["correct"].asBoolean() }["id"].asText())
                "LISTEN_REPEAT" -> mapOf("knewIt" to true)
                "MATCH_PAIRS" -> mapOf(
                    "pairs" to options.filter { it["arabic"]?.isNull == false }.map { a -> listOf(a["id"].asText(), options.first { it["id"] != a["id"] && it["matchKey"] == a["matchKey"] }["id"].asText()) },
                    "mistakes" to 0,
                )
                else -> error("no answer for ${e["type"]}")
            }
            mapOf("exerciseId" to e["id"].asText(), "answer" to answer)
        }
        val withoutListening = attempts.filter { a -> lesson["exercises"].first { it["id"].asText() == a["exerciseId"] }["type"].asText().startsWith("LISTEN").not() }
        assertEquals("incomplete", call(post("/api/lessons/$firstId/complete"), token, mapOf("clientCompletionId" to "a-1", "attempts" to withoutListening), status = 400)["code"].asText())
        val done = call(post("/api/lessons/$firstId/complete"), token, mapOf("clientCompletionId" to "a-2", "attempts" to attempts))
        assertEquals(0, done["mistakes"].asInt())
    }

    @Test
    fun `only reviewers see the review queue, and a placeholder can't be approved`() {
        val learner = signUp()
        assertEquals("forbidden", call(get("/api/review/audio"), learner, status = 403)["code"].asText())

        val reviewer = signUp("REVIEWER")
        val queue = call(get("/api/review/audio?status=IN_REVIEW"), reviewer)
        val alif = queue.first { it["code"].asText() == "letter:alif" }
        assertTrue(alif["placeholder"].asBoolean())
        assertEquals("ألف", alif["spokenText"].asText())

        assertEquals("placeholder", call(post("/api/review/audio/letter:alif"), reviewer, mapOf("status" to "APPROVED"), status = 409)["code"].asText())
        assertThrows<DataIntegrityViolationException>("the database refuses it too") {
            jdbc.update("update audio_asset set review_status = 'APPROVED' where code = 'letter:alif'")
        }

        val asked = call(post("/api/review/audio/letter:alif"), reviewer, mapOf("status" to "CHANGES_REQUESTED", "qualification" to "Ijazah in Hafs", "notes" to "Needs a real reader"))
        assertEquals("CHANGES_REQUESTED", asked["reviewStatus"].asText())
        assertEquals("Bilal", asked["lastReview"]["reviewer"].asText())
        assertEquals("Ijazah in Hafs", asked["lastReview"]["qualification"].asText())
        assertTrue(jdbc.queryForObject("select count(*) from admin_audit where entity_type = 'AUDIO' and entity_id = 'letter:alif' and action = 'REVIEW'", Int::class.java)!! >= 1, "the decision is in the audit log")
        jdbc.update("update audio_asset set review_status = 'IN_REVIEW' where code = 'letter:alif'")
    }

    @Test
    fun `in production only approved recordings play`() {
        val production = AudioCatalog(jdbc, AudioProperties(allowPlaceholders = false, baseUrl = "https://cdn.example.org/audio/"))
        assertNull(production.playable(listOf("letter:alif"))["letter:alif"], "a placeholder never plays in production")

        val code = "letter:test-${UUID.randomUUID().toString().take(8)}"
        jdbc.update(
            "insert into audio_asset (code, kind, storage_key, license, sha256, placeholder, review_status) values (?, 'LETTER', 'abc.mp3', 'test', 'x', false, 'IN_REVIEW')",
            code,
        )
        assertNull(production.playable(listOf(code))[code], "not until it's approved")
        val reviewer = signUp("REVIEWER")
        call(post("/api/review/audio/$code"), reviewer, mapOf("status" to "APPROVED"))
        assertEquals("https://cdn.example.org/audio/abc.mp3", production.playable(listOf(code))[code]?.url)
        jdbc.update("delete from audio_asset where code = ?", code)
    }

    private fun audioPack(code: String, sha: String, placeholder: Boolean) = json.readTree(
        """{"sources":[{"code":"test-source","title":"Test"}],"audio":[{"code":"$code","kind":"LETTER","storageKey":"$sha.mp3","sha256":"$sha","license":"test","source":"test-source","placeholder":$placeholder}]}""",
    )
    private fun clip(code: String) = jdbc.queryForMap("select sha256, placeholder, review_status from audio_asset where code = ?", code)

    @Test
    fun `a real recording replaces the placeholder, goes to review, and is never overwritten by it again`() {
        val code = "letter:swap-${UUID.randomUUID().toString().take(8)}"
        loader.load(audioPack(code, "p1", placeholder = true))
        loader.load(audioPack(code, "r1", placeholder = false))
        assertEquals(mapOf("sha256" to "r1", "placeholder" to false, "review_status" to "IN_REVIEW"), clip(code))

        jdbc.update("update audio_asset set review_status = 'APPROVED' where code = ?", code)
        loader.load(audioPack(code, "p1", placeholder = true))
        assertEquals("r1", clip(code)["sha256"], "the placeholder pack loading again changes nothing")
        loader.load(audioPack(code, "r1", placeholder = false))
        assertEquals("APPROVED", clip(code)["review_status"], "the same file keeps its approval")
        loader.load(audioPack(code, "r2", placeholder = false))
        assertEquals("IN_REVIEW", clip(code)["review_status"], "a new take is reviewed again")
        jdbc.update("delete from audio_asset where code = ?", code)
    }
}
