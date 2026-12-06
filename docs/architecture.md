# QuranLingo architecture

## Principles

- **Authentic content only.** Quranic text, translations, transliterations, tajweed rules and recitations come from
  named, licensed sources (`content_source`) and pass review (`content_review`) before learners see them. The app never
  makes them up. Teaching text written by us (letter names, sound hints) is marked as ours and awaits teacher review.
  Until a lesson is approved, the app says so.
- **The server decides.** The app grades answers for instant feedback, but the server grades every attempt again
  before it awards XP, streaks or achievements.
- **Forgiving and offline-tolerant.** Completions are idempotent on a client-made id, so a retried upload counts once.
  A lesson finished offline is accepted for up to 7 days, and its day is the learner's own, in their time zone.
- **Kind, not punishing.** A mistake costs a heart and the exercise comes back later in the lesson. Running out of
  hearts offers a fresh try. Missed skills come up for review straight away.

## Backend (`backend/`)

Spring Boot 3.5 in Kotlin, with JdbcTemplate (no ORM) over Postgres 16 and Flyway migrations. The packages follow
the app's areas:

| Package | What it does |
| --- | --- |
| `identity` | Register, sign in (5 failed tries lock the account for 15 minutes), rotating refresh tokens (stored only as SHA-256 hashes), password reset by an emailed 6-digit code, and the JWT security chain with CORS |
| `profile` | `/api/me`: name, daily goal, time zone, reminders, transliteration, and account deletion |
| `content` | Loads the JSON content packs at start-up, as an idempotent upsert keyed by slug and code. Each lesson keeps a content hash and version; options keep stable ids |
| `curriculum` | The course, the learning path (lessons locked, available or completed), lessons and their answer keys |
| `learning` | The rules (levels, streaks, spaced repetition, grading, the daily challenge), completions, XP and achievements |
| `practice` | Practice sessions built from finished lessons, weakest and most overdue skills first |
| `progress` | The Learn home, the progress dashboard and achievements |

### Rules

- **XP:** a lesson's reward the first time, then half of it (at least 5) to repeat it. A practice session gives 10. Add 5 for no mistakes and 10 for the day's challenge.
- **Levels:** level *n* starts at 25·n·(n−1) XP: 0, 50, 150, 300, 500 and so on.
- **Streaks:** days, in the learner's time zone, with at least one lesson or practice. A streak lasts until the end of the day after the last one.
- **Daily goal:** 10, 20, 30 or 50 XP. Each day's goal is kept, so changing it doesn't rewrite the past.
- **Daily challenge:** it rotates daily among a perfect lesson, two lessons, and one practice session.
- **Revision:** a light SM-2 per skill (e.g. `letter:ba`). Getting a skill right pushes it out 1, 3 and then about 8 days. A mistake makes it due now.

### Schema (`V1__schema.sql`)

| Area | Tables |
| --- | --- |
| Accounts | `app_user`, `user_profile`, `refresh_token`, `password_reset` |
| Content and provenance | `content_source`, `content_review`, `audio_asset`, `arabic_letter`, `vocabulary` |
| Quran (Phase 3) | `surah`, `verse`, `verse_translation`, `verse_word` |
| Curriculum | `course`, `unit`, `lesson`, `exercise`, `exercise_option` |
| Learning | `user_lesson_progress`, `lesson_completion`, `user_exercise_attempt`, `xp_transaction`, `streak_day`, `daily_goal`, `user_skill`, `revision_schedule`, `memorisation_record` |
| Engagement | `achievement`, `user_achievement`, `notification` |
| Administration | `admin_audit` |

Exercise types are `TEACH`, `MULTIPLE_CHOICE`, `LISTEN_SELECT`, `MATCH_PAIRS`, `ARRANGE`, `FILL_MISSING`,
`LISTEN_REPEAT`, `VERSE_SEQUENCE`, `FLASHCARD` and `READING_COMPREHENSION`. Phase 1 content uses the four that need no
audio: `TEACH`, `MULTIPLE_CHOICE`, `MATCH_PAIRS` and `ARRANGE`.

### API

All endpoints are under `/api`, with errors returned as RFC 7807 problem JSON carrying a `code`. Swagger UI is at `/swagger-ui.html`.

| Method and path | Purpose |
| --- | --- |
| `POST /auth/register`, `/auth/login`, `/auth/refresh`, `/auth/logout` | Accounts and sessions |
| `POST /auth/forgot-password`, `/auth/reset-password` | Password reset |
| `GET`, `PATCH`, `DELETE /me` | Profile and preferences; delete the account (needs the password) |
| `GET /me/home` | The Learn home: streak, goal, challenge, level, the next lesson and revision due |
| `GET /me/progress`, `/me/achievements` | The progress dashboard |
| `GET /courses`, `/courses/{slug}/path` | The learning path |
| `GET /lessons/{id}` | A lesson and its exercises (409 `lesson_locked` until it opens) |
| `POST /lessons/{id}/complete` | Every attempt, wrong ones included, with a `clientCompletionId` |
| `GET /practice/session`, `POST /practice/complete` | Practice |

`/api/admin/**` is reserved for the CMS and needs the `ADMIN` role.

## Audio

Clips are recorded, imported with `tools/audio/import.mjs` (trimmed, loudness-normalised, 64 kbps mono MP3, named
by content hash), and described in `content/audio-*.json`, which loads into `audio_asset` as `IN_REVIEW`. A reviewer
approves each one in the app (`/api/review/audio`, roles `REVIEWER` or `ADMIN`), and every decision is kept in
`content_review` and `admin_audit`. A clip whose file changes goes back to review.

Lessons name clips by code in the exercise prompt (`"audio": "letter:ba"`). The API attaches a clip only when it
may be played, and leaves out listening exercises (`LISTEN_SELECT`, `LISTEN_REPEAT`) whose clip may not, so a lesson
is always complete without them. Files are served at `/media/audio/` locally, or from `QURANLINGO_AUDIO_BASE_URL`
(a bucket or CDN) in production, as immutable.

Until a reader records the real clips, a synthetic placeholder voice (`tools/audio/make-placeholders.mjs`) stands in.
It plays only where `quranlingo.audio.allow-placeholders` is on, is labelled in the app, can't be approved (a
database constraint), and never replaces a real recording.

In the app, clips play on new letters and listening questions, with a slower replay, through the silent switch. The
next few clips are fetched ahead and kept on the phone, so lessons work offline once played. "Listen and repeat" lets
the learner record themselves and compare. The recording stays on the device, and the learner judges it: answering
"I need more practice" brings the step back without costing a heart.

## Mobile app (`mobile/`)

Expo SDK 57 with expo-router and TanStack Query. The refresh token is kept in the Keychain or Keystore (local storage
on the web), and the access token only in memory. Arabic is set in Amiri (SIL OFL).

```
(auth)        welcome · sign-in · sign-up · forgot-password (two steps)
(tabs)        Learn · Practice · Quran · Progress · Profile
lesson/[id]   the lesson player
practice-session
review-audio  reviewers: listen, approve or ask again
```

The lesson player (`components/LessonPlayer.tsx`) and its rules (`lib/lessonQueue.ts`, tested with `node --test`) give
every lesson the same flow: hearts, a progress bar, Check, feedback with the right answer and explanation, a wrong
answer coming back, the out-of-hearts screen, and saving with retries, then the celebration.

## Curriculum

| Unit | Title | Phase |
| --- | --- | --- |
| 1 | The Arabic alphabet: 28 letters in 7 lessons and a checkpoint | **1 (released)** |
| 2 | Letter shapes and connections | 2 |
| 3 | Arabic vowels | 2 |
| 4 | Reading Arabic words | 2 |
| 5 | Quranic reading | 2 |
| 6 | Tajweed fundamentals | 3 |
| 7 | Quranic vocabulary | 3 |
| 8 | Surah learning | 3 |
| 9 | Reading fluency | 3 |

Units 2 to 9 already appear on the path as coming, so the shape of the course is visible from day one.

## Phases

1. **Foundation (done):** schema, API, accounts, the learning path, Unit 1, the exercise engine, XP, streaks, goals, challenges, achievements, practice and progress.
2. **Reading:** Units 2 to 5, with real recordings of letters and vowels through the audio pipeline (built; placeholder voice until recorded). Also push reminders using the saved reminder settings.
3. **The Quran:** verified Quran text (e.g. the Tanzil Uthmani text, under its licence), translations with attribution, and licensed recitations. Adds the Quran tab's reader and Units 6 to 9: tajweed, vocabulary, surahs and fluency. Also pronunciation practice: recording and playback, with honest comparison rather than automatic grading.
4. **Memorisation and administration:** memorisation tracking with revision schedules, and the admin CMS for content, reviews, audio and the audit log.
