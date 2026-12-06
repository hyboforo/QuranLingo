package com.quranlingo

import com.fasterxml.jackson.databind.JsonNode
import com.fasterxml.jackson.databind.ObjectMapper
import com.fasterxml.jackson.databind.node.ObjectNode
import com.quranlingo.identity.Mailer
import org.junit.jupiter.api.Test
import org.springframework.beans.factory.annotation.Autowired
import org.springframework.boot.test.autoconfigure.web.servlet.AutoConfigureMockMvc
import org.springframework.boot.test.context.SpringBootTest
import org.springframework.boot.test.context.TestConfiguration
import org.springframework.context.annotation.Bean
import org.springframework.context.annotation.Primary
import org.springframework.http.MediaType
import org.springframework.test.web.servlet.MockMvc
import org.springframework.test.web.servlet.request.MockHttpServletRequestBuilder
import org.springframework.test.web.servlet.request.MockMvcRequestBuilders.delete
import org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get
import org.springframework.test.web.servlet.request.MockMvcRequestBuilders.patch
import org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post
import java.util.UUID
import java.util.concurrent.CopyOnWriteArrayList
import kotlin.test.assertEquals
import kotlin.test.assertFalse
import kotlin.test.assertNotNull
import kotlin.test.assertTrue

/**
 * A learner's journey through the real API and a real Postgres: what the app does, end to end. Needs the database
 * named by TEST_DB_URL (default: localhost:5434/quranlingo_test, as CI and the README set up).
 */
@SpringBootTest(
    properties = [
        "spring.datasource.url=\${TEST_DB_URL:jdbc:postgresql://localhost:5434/quranlingo_test}",
        "spring.flyway.clean-disabled=false",
    ],
)
@AutoConfigureMockMvc
class LearnerJourneyTest {
    @Autowired lateinit var mvc: MockMvc
    @Autowired lateinit var json: ObjectMapper
    @Autowired lateinit var mail: SentMail

    @TestConfiguration
    class Config {
        @Bean fun sentMail() = SentMail()

        @Bean @Primary
        fun recordingMailer(sent: SentMail) = Mailer { to, subject, body -> sent.messages += Triple(to, subject, body) }
    }

    class SentMail { val messages = CopyOnWriteArrayList<Triple<String, String, String>>() }

    private fun email() = "learner-${UUID.randomUUID()}@example.com"

    private fun call(request: MockHttpServletRequestBuilder, token: String? = null, body: Any? = null, status: Int = 200): JsonNode {
        if (token != null) request.header("Authorization", "Bearer $token")
        if (body != null) request.contentType(MediaType.APPLICATION_JSON).content(json.writeValueAsString(body))
        val response = mvc.perform(request).andReturn().response
        assertEquals(status, response.status, "${request.buildRequest(org.springframework.mock.web.MockServletContext()).requestURI}: ${response.contentAsString}")
        return if (response.contentAsString.isBlank()) json.nullNode() else json.readTree(response.contentAsString)
    }

    private fun register(email: String = email(), password: String = "bismillah-123") =
        call(post("/api/auth/register"), body = mapOf("email" to email, "password" to password, "displayName" to "Amina", "timeZone" to "Africa/Accra"), status = 201)

    /** The right answer to every exercise, as the app would send after a flawless lesson. */
    private fun rightAnswers(lesson: JsonNode): List<Map<String, Any>> = lesson["exercises"].filter { it["type"].asText() != "TEACH" }.map { e ->
        val options = e["options"].toList()
        val answer: Any = when (e["type"].asText()) {
            "MULTIPLE_CHOICE" -> mapOf("optionId" to options.first { it["correct"].asBoolean() }["id"].asText())
            "MATCH_PAIRS" -> mapOf(
                "pairs" to options.filter { it["arabic"]?.isNull == false }.map { a ->
                    listOf(a["id"].asText(), options.first { it["id"] != a["id"] && it["matchKey"] == a["matchKey"] }["id"].asText())
                },
                "mistakes" to 0,
            )
            "ARRANGE" -> mapOf("order" to options.sortedBy { it["matchKey"].asText().toInt() }.map { it["id"].asText() })
            else -> error("no answer for ${e["type"]}")
        }
        mapOf("exerciseId" to e["id"].asText(), "answer" to answer)
    }

    private fun wrongAnswer(lesson: JsonNode): Map<String, Any> {
        val mc = lesson["exercises"].first { it["type"].asText() == "MULTIPLE_CHOICE" }
        return mapOf("exerciseId" to mc["id"].asText(), "answer" to mapOf("optionId" to mc["options"].first { !it["correct"].asBoolean() }["id"].asText()))
    }

    @Test
    fun `a new learner signs up, sees the path, finishes the first lesson and unlocks the next`() {
        val token = register()["accessToken"].asText()

        val home = call(get("/api/me/home"), token)
        assertEquals("Amina", home["displayName"].asText())
        assertEquals(0, home["streak"]["current"].asInt())
        assertEquals(0, home["totalXp"].asInt())
        assertFalse(home["canPractise"].asBoolean())
        val firstId = home["continueLesson"]["id"].asText()

        val path = call(get("/api/courses/quran-reading/path"), token)
        val units = path["units"]
        assertEquals(9, units.size())
        assertEquals(8, units[0]["totalLessons"].asInt())
        assertFalse(units[1]["available"].asBoolean(), "later units show as coming")
        val lessons = units[0]["lessons"]
        assertEquals("AVAILABLE", lessons[0]["state"].asText())
        assertEquals("LOCKED", lessons[1]["state"].asText())
        assertEquals("lesson_locked", call(get("/api/lessons/${lessons[1]["id"].asText()}"), token, status = 409)["code"].asText())

        val lesson = call(get("/api/lessons/$firstId"), token)
        assertTrue(lesson["exercises"].count { it["type"].asText() == "TEACH" } == 4, "the first lesson teaches four letters")
        val answers = rightAnswers(lesson)
        assertTrue(answers.size in 5..12)

        // Not every exercise answered: refused, and nothing is recorded.
        assertEquals("incomplete", call(post("/api/lessons/$firstId/complete"), token,
            mapOf("clientCompletionId" to "c-partial", "attempts" to answers.drop(1)), status = 400)["code"].asText())

        val done = call(post("/api/lessons/$firstId/complete"), token, mapOf("clientCompletionId" to "c-1", "attempts" to answers))
        assertTrue(done["recorded"].asBoolean())
        // The lesson's 10 XP and the no-mistakes bonus; the day's challenge may add its own bonus on top.
        val lessonXp = done["xpBreakdown"].filter { it["reason"].asText() != "DAILY_CHALLENGE" }.associate { it["reason"].asText() to it["amount"].asInt() }
        assertEquals(mapOf("LESSON" to 10, "PERFECT_BONUS" to 5), lessonXp)
        assertEquals(1.0, done["accuracy"].asDouble())
        assertEquals(1, done["streak"]["current"].asInt())
        assertTrue(done["streakExtended"].asBoolean())
        val earned = done["newAchievements"].map { it["code"].asText() }.toSet()
        assertTrue("FIRST_LESSON" in earned && "PERFECT_LESSON" in earned, "earned $earned")
        assertEquals(lessons[1]["id"].asText(), done["nextLessonId"].asText())

        // The same submission again (a retry, or an offline queue): reported, not counted twice.
        val again = call(post("/api/lessons/$firstId/complete"), token, mapOf("clientCompletionId" to "c-1", "attempts" to answers))
        assertFalse(again["recorded"].asBoolean())
        assertEquals(done["totalXp"].asInt(), again["totalXp"].asInt())

        val after = call(get("/api/courses/quran-reading/path"), token)["units"][0]["lessons"]
        assertEquals("COMPLETED", after[0]["state"].asText())
        assertEquals("AVAILABLE", after[1]["state"].asText())
        assertTrue(after[1]["current"].asBoolean())
        assertTrue(call(get("/api/me/home"), token)["canPractise"].asBoolean())
    }

    @Test
    fun `a mistake costs the bonus, not the lesson, and brings the letter back for revision`() {
        val token = register()["accessToken"].asText()
        val firstId = call(get("/api/me/home"), token)["continueLesson"]["id"].asText()
        val lesson = call(get("/api/lessons/$firstId"), token)
        val wrong = wrongAnswer(lesson)
        val done = call(post("/api/lessons/$firstId/complete"), token,
            mapOf("clientCompletionId" to "c-1", "attempts" to listOf(wrong) + rightAnswers(lesson)))
        assertEquals(listOf("LESSON" to 10), done["xpBreakdown"].filter { it["reason"].asText() != "DAILY_CHALLENGE" }.map { it["reason"].asText() to it["amount"].asInt() })
        assertEquals(1, done["mistakes"].asInt())
        assertTrue(done["accuracy"].asDouble() < 1.0)

        val progress = call(get("/api/me/progress"), token)
        assertEquals(1, progress["lessonsCompleted"].asInt())
        assertEquals(28, progress["lettersTotal"].asInt())
        assertEquals("Learning the Arabic alphabet", progress["readingLevel"].asText())
        assertEquals(7, progress["weeklyActivity"].size())
        assertEquals(done["xpEarned"].asInt(), progress["weeklyActivity"].last()["xp"].asInt())
        assertTrue(progress["needsRevision"].any { it["due"].asBoolean() }, "the letter answered wrongly is due again soon")

        // Repeating a lesson earns half its XP (at least 5), plus the bonus this time.
        val repeat = call(post("/api/lessons/$firstId/complete"), token, mapOf("clientCompletionId" to "c-2", "attempts" to rightAnswers(lesson)))
        assertEquals(listOf("LESSON_REPEAT" to 5, "PERFECT_BONUS" to 5), repeat["xpBreakdown"].filter { it["reason"].asText() != "DAILY_CHALLENGE" }.map { it["reason"].asText() to it["amount"].asInt() })
    }

    @Test
    fun `practice draws on finished lessons only, and a session counts towards XP`() {
        val token = register()["accessToken"].asText()
        assertEquals("nothing_to_practise", call(get("/api/practice/session"), token, status = 409)["code"].asText())

        val firstId = call(get("/api/me/home"), token)["continueLesson"]["id"].asText()
        val lesson = call(get("/api/lessons/$firstId"), token)
        call(post("/api/lessons/$firstId/complete"), token, mapOf("clientCompletionId" to "c-1", "attempts" to rightAnswers(lesson)))

        val session = call(get("/api/practice/session"), token)
        val exercises = session["exercises"]
        assertTrue(exercises.size() in 1..8)
        val lessonIds = lesson["exercises"].map { it["id"].asText() }.toSet()
        assertTrue(exercises.all { it["id"].asText() in lessonIds })

        val done = call(post("/api/practice/complete"), token,
            mapOf("clientCompletionId" to "p-1", "attempts" to rightAnswers(json.createObjectNode().set<ObjectNode>("exercises", exercises))))
        assertTrue(done["xpBreakdown"].any { it["reason"].asText() == "PRACTICE" && it["amount"].asInt() == 10 })

        // An exercise from a lesson not yet finished can't be smuggled into practice.
        val locked = call(get("/api/courses/quran-reading/path"), token)["units"][0]["lessons"][2]["id"].asText()
        assertEquals(409, mvc.perform(get("/api/lessons/$locked").header("Authorization", "Bearer $token")).andReturn().response.status)
    }

    @Test
    fun `sign in, refresh tokens that work once, and sign out`() {
        val email = email()
        register(email)
        assertEquals("wrong_credentials", call(post("/api/auth/login"), body = mapOf("email" to email, "password" to "not-it-at-all"), status = 401)["code"].asText())
        assertEquals("wrong_credentials", call(post("/api/auth/login"), body = mapOf("email" to "nobody-${UUID.randomUUID()}@example.com", "password" to "whatever1"), status = 401)["code"].asText())

        val session = call(post("/api/auth/login"), body = mapOf("email" to email.uppercase(), "password" to "bismillah-123"))
        val refresh = session["refreshToken"].asText()
        val renewed = call(post("/api/auth/refresh"), body = mapOf("refreshToken" to refresh))
        assertNotNull(renewed["accessToken"])
        assertEquals("session_expired", call(post("/api/auth/refresh"), body = mapOf("refreshToken" to refresh), status = 401)["code"].asText())

        call(post("/api/auth/logout"), body = mapOf("refreshToken" to renewed["refreshToken"].asText()), status = 204)
        call(post("/api/auth/refresh"), body = mapOf("refreshToken" to renewed["refreshToken"].asText()), status = 401)
        call(get("/api/me/home"), status = 401)
        assertEquals("email_taken", call(post("/api/auth/register"), body = mapOf("email" to email.uppercase(), "password" to "another-pass-1", "displayName" to "B"), status = 409)["code"].asText())
    }

    @Test
    fun `a password reset by emailed code signs every other device out`() {
        val email = email()
        val old = register(email)
        call(post("/api/auth/forgot-password"), body = mapOf("email" to email), status = 202)
        call(post("/api/auth/forgot-password"), body = mapOf("email" to "nobody-${UUID.randomUUID()}@example.com"), status = 202)
        val code = Regex("\\b(\\d{6})\\b").find(mail.messages.last { it.first == email }.third)!!.groupValues[1]

        assertEquals("invalid_code", call(post("/api/auth/reset-password"),
            body = mapOf("email" to email, "code" to if (code == "000000") "111111" else "000000", "newPassword" to "a-new-password"), status = 400)["code"].asText())
        call(post("/api/auth/reset-password"), body = mapOf("email" to email, "code" to code, "newPassword" to "a-new-password"))
        call(post("/api/auth/refresh"), body = mapOf("refreshToken" to old["refreshToken"].asText()), status = 401)
        call(post("/api/auth/login"), body = mapOf("email" to email, "password" to "a-new-password"))
        call(post("/api/auth/reset-password"), body = mapOf("email" to email, "code" to code, "newPassword" to "yet-another-one"), status = 400)
    }

    @Test
    fun `profile preferences change, and deleting the account takes everything with it`() {
        val email = email()
        val token = register(email)["accessToken"].asText()
        val updated = call(patch("/api/me"), token, mapOf("dailyGoalXp" to 30, "reminderTime" to "06:30", "displayName" to "Amina K."))
        assertEquals(30, updated["dailyGoalXp"].asInt())
        assertEquals("06:30", updated["reminderTime"].asText())
        assertEquals("invalid_goal", call(patch("/api/me"), token, mapOf("dailyGoalXp" to 15), status = 400)["code"].asText())
        assertEquals(30, call(get("/api/me/home"), token)["dailyGoal"]["goalXp"].asInt())

        assertEquals("wrong_password", call(delete("/api/me"), token, mapOf("password" to "not-mine"), status = 400)["code"].asText())
        call(delete("/api/me"), token, mapOf("password" to "bismillah-123"), status = 204)
        call(post("/api/auth/login"), body = mapOf("email" to email, "password" to "bismillah-123"), status = 401)
    }

    @Test
    fun `swagger documents the API`() {
        val docs = call(get("/v3/api-docs"))
        assertTrue(docs["paths"].has("/api/lessons/{id}/complete"))
    }
}
