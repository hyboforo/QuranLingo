package com.quranlingo.content

import com.fasterxml.jackson.databind.JsonNode
import com.fasterxml.jackson.databind.ObjectMapper
import com.quranlingo.shared.sha256
import org.slf4j.LoggerFactory
import org.springframework.boot.ApplicationArguments
import org.springframework.boot.ApplicationRunner
import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty
import org.springframework.core.io.support.PathMatchingResourcePatternResolver
import org.springframework.jdbc.core.JdbcTemplate
import org.springframework.stereotype.Component
import org.springframework.transaction.support.TransactionTemplate
import java.util.UUID

/**
 * Loads the content packs in `classpath:content/` into the database at startup.
 *
 * Idempotent and keyed by slug and code, so it runs on every start: an edited pack updates rows in place, a lesson
 * whose exercises changed gets a new content_version (so phones drop their cached copy), and an exercise taken out of
 * a pack is retired rather than deleted, because learners' attempts point at it. Options are matched by position, so
 * their ids, which answers refer to, stay the same across reloads.
 *
 * This is how phase-one content arrives. From phase four the admin CMS edits the same tables directly, and packs
 * become the way to ship a reviewed batch of content, not the only way.
 */
@Component
@ConditionalOnProperty(prefix = "quranlingo.content", name = ["load-on-start"], havingValue = "true", matchIfMissing = true)
class ContentLoader(private val jdbc: JdbcTemplate, private val json: ObjectMapper, private val tx: TransactionTemplate) : ApplicationRunner {
    private val log = LoggerFactory.getLogger(javaClass)

    override fun run(args: ApplicationArguments) {
        PathMatchingResourcePatternResolver().getResources("classpath:content/*.json").sortedBy { it.filename }.forEach { resource ->
            // One transaction per pack: a pack that fails halfway leaves the database as it was.
            resource.inputStream.use { stream -> json.readTree(stream).let { tree -> tx.executeWithoutResult { load(tree) } } }
            log.info("Loaded content pack {}", resource.filename)
        }
    }

    fun load(pack: JsonNode) {
        val sources = loadSources(pack)
        // An audio pack (written by tools/audio/import.mjs) holds clips only.
        if (pack.has("audio")) return loadAudio(pack["audio"], sources)

        val course = pack["course"]
        val courseId = jdbc.queryForObject(
            """
            insert into course (slug, title, description, position, published) values (?, ?, ?, ?, true)
            on conflict (slug) do update set title = excluded.title, description = excluded.description, position = excluded.position
            returning id
            """.trimIndent(),
            UUID::class.java, course.text("slug"), course.text("title"), course.textOrNull("description"), course["position"].asInt(),
        )!!

        val units = pack["units"].associate { u ->
            u.text("slug") to jdbc.queryForObject(
                """
                insert into unit (course_id, slug, position, title, description, phase, published) values (?, ?, ?, ?, ?, ?, true)
                on conflict (slug) do update set course_id = excluded.course_id, position = excluded.position, title = excluded.title,
                    description = excluded.description, phase = excluded.phase
                returning id
                """.trimIndent(),
                UUID::class.java, courseId, u.text("slug"), u["position"].asInt(), u.text("title"), u.textOrNull("description"), u["phase"].asInt(),
            )!!
        }

        val letterSource = sources.values.firstOrNull()
        pack["letters"]?.forEach { l ->
            val forms = l["forms"]
            jdbc.update(
                """
                insert into arabic_letter (code, position, letter, name_arabic, name, transliteration, sound_description,
                    form_isolated, form_initial, form_medial, form_final, connects_to_next, source_id)
                values (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                on conflict (code) do update set position = excluded.position, letter = excluded.letter, name_arabic = excluded.name_arabic,
                    name = excluded.name, transliteration = excluded.transliteration, sound_description = excluded.sound_description,
                    form_isolated = excluded.form_isolated, form_initial = excluded.form_initial, form_medial = excluded.form_medial,
                    form_final = excluded.form_final, connects_to_next = excluded.connects_to_next, source_id = excluded.source_id
                """.trimIndent(),
                l.text("code"), l["position"].asInt(), l.text("letter"), l.text("nameArabic"), l.text("name"), l.text("transliteration"),
                l.text("soundDescription"), forms.text("isolated"), forms.text("initial"), forms.text("medial"), forms.text("final"),
                l["connectsToNext"].asBoolean(), letterSource,
            )
        }

        pack["lessons"]?.fields()?.forEach { (unitSlug, lessons) ->
            val unitId = units[unitSlug] ?: error("Content pack lessons name unit '$unitSlug', which the pack doesn't define")
            lessons.forEach { loadLesson(unitId, it, sources) }
        }

        pack["achievements"]?.forEach { a ->
            jdbc.update(
                """
                insert into achievement (code, title, description, icon, criteria_type, threshold, criteria_ref, position)
                values (?, ?, ?, ?, ?, ?, ?, ?)
                on conflict (code) do update set title = excluded.title, description = excluded.description, icon = excluded.icon,
                    criteria_type = excluded.criteria_type, threshold = excluded.threshold, criteria_ref = excluded.criteria_ref, position = excluded.position
                """.trimIndent(),
                a.text("code"), a.text("title"), a.text("description"), a.text("icon"), a.text("criteriaType"), a["threshold"].asInt(),
                a.textOrNull("criteriaRef"), a["position"].asInt(),
            )
        }
    }

    private fun loadSources(pack: JsonNode): Map<String, UUID> = (pack["sources"] ?: json.createArrayNode()).associate { s ->
        s.text("code") to jdbc.queryForObject(
            """
            insert into content_source (code, title, url, license, notes) values (?, ?, ?, ?, ?)
            on conflict (code) do update set title = excluded.title, url = excluded.url, license = excluded.license, notes = excluded.notes
            returning id
            """.trimIndent(),
            UUID::class.java, s.text("code"), s.text("title"), s.textOrNull("url"), s.textOrNull("license"), s.textOrNull("notes"),
        )!!
    }

    /**
     * Clips, keyed by code. A clip whose file changed (a new recording) goes back to review; one that is the same file
     * keeps its review. A placeholder is always IN_REVIEW, can never be approved, and never replaces a real recording.
     */
    private fun loadAudio(clips: JsonNode, sources: Map<String, UUID>) {
        clips.forEach { c ->
            val placeholder = c["placeholder"]?.asBoolean() ?: false
            jdbc.update(
                """
                insert into audio_asset (code, kind, storage_key, mime_type, duration_ms, reciter, license, source_id, sha256, size_bytes,
                    spoken_text, placeholder, review_status)
                values (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'IN_REVIEW')
                on conflict (code) do update set kind = excluded.kind, storage_key = excluded.storage_key, mime_type = excluded.mime_type,
                    duration_ms = excluded.duration_ms, reciter = excluded.reciter, license = excluded.license, source_id = excluded.source_id,
                    sha256 = excluded.sha256, size_bytes = excluded.size_bytes, spoken_text = excluded.spoken_text, placeholder = excluded.placeholder,
                    review_status = case when audio_asset.sha256 is not distinct from excluded.sha256 and not excluded.placeholder
                                         then audio_asset.review_status else 'IN_REVIEW' end,
                    updated_at = now()
                -- A placeholder never replaces a real recording, whichever pack loads first.
                where not (excluded.placeholder and not audio_asset.placeholder)
                """.trimIndent(),
                c.text("code"), c.text("kind"), c.text("storageKey"), c.textOrNull("mimeType") ?: "audio/mpeg", c["durationMs"]?.asInt(),
                c.textOrNull("reciter"), c.text("license"), c.textOrNull("source")?.let { sources[it] ?: error("Audio pack: unknown source '$it'") },
                c.text("sha256"), c["sizeBytes"]?.asInt(), c.textOrNull("text"), placeholder,
            )
        }
    }

    private fun loadLesson(unitId: UUID, lesson: JsonNode, sources: Map<String, UUID>) {
        val hash = sha256(json.writeValueAsString(lesson["exercises"]))
        val lessonId = jdbc.queryForObject(
            """
            insert into lesson (unit_id, slug, position, title, description, kind, difficulty, xp_reward, published, source_id, content_hash)
            values (?, ?, ?, ?, ?, ?, ?, ?, true, ?, ?)
            on conflict (slug) do update set unit_id = excluded.unit_id, position = excluded.position, title = excluded.title,
                description = excluded.description, kind = excluded.kind, difficulty = excluded.difficulty, xp_reward = excluded.xp_reward,
                source_id = excluded.source_id,
                content_version = lesson.content_version + case when lesson.content_hash is distinct from excluded.content_hash then 1 else 0 end,
                content_hash = excluded.content_hash
            returning id
            """.trimIndent(),
            UUID::class.java, unitId, lesson.text("slug"), lesson["position"].asInt(), lesson.text("title"), lesson.textOrNull("description"),
            lesson.text("kind"), lesson["difficulty"].asInt(), lesson["xpReward"].asInt(), lesson.textOrNull("source")?.let { sources[it] }, hash,
        )!!

        val keys = mutableListOf<String>()
        lesson["exercises"].forEach { e ->
            keys += e.text("key")
            val exerciseId = jdbc.queryForObject(
                """
                insert into exercise (lesson_id, key, position, type, prompt, answer, explanation, skills, retired)
                values (?, ?, ?, ?, ?::jsonb, ?::jsonb, ?, ?, false)
                on conflict (lesson_id, key) do update set position = excluded.position, type = excluded.type, prompt = excluded.prompt,
                    answer = excluded.answer, explanation = excluded.explanation, skills = excluded.skills, retired = false
                returning id
                """.trimIndent(),
                UUID::class.java, lessonId, e.text("key"), e["position"].asInt(), e.text("type"),
                json.writeValueAsString(e["prompt"] ?: json.createObjectNode()), json.writeValueAsString(e["answer"] ?: json.createObjectNode()),
                e.textOrNull("explanation"), e["skills"]?.map { it.asText() }?.toTypedArray() ?: emptyArray<String>(),
            )!!
            val options = e["options"]?.toList() ?: emptyList()
            options.forEachIndexed { i, o ->
                jdbc.update(
                    """
                    insert into exercise_option (exercise_id, position, label, arabic, is_correct, match_key) values (?, ?, ?, ?, ?, ?)
                    on conflict (exercise_id, position) do update set label = excluded.label, arabic = excluded.arabic,
                        is_correct = excluded.is_correct, match_key = excluded.match_key
                    """.trimIndent(),
                    exerciseId, i + 1, o.textOrNull("label"), o.textOrNull("arabic"), o["correct"]?.asBoolean() ?: false, o.textOrNull("matchKey"),
                )
            }
            jdbc.update("delete from exercise_option where exercise_id = ? and position > ?", exerciseId, options.size)
        }
        jdbc.update("update exercise set retired = true where lesson_id = ? and not (key = any(?))", lessonId, keys.toTypedArray())
    }

    private fun JsonNode.text(field: String): String = this[field]?.takeUnless { it.isNull }?.asText() ?: error("Content pack: '$field' is missing")
    private fun JsonNode.textOrNull(field: String): String? = this[field]?.takeUnless { it.isNull }?.asText()
}
