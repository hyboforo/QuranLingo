-- QuranLingo :: the whole schema, including the tables later phases fill.
--
-- Laid out once so that phases 2 to 4 add content and code, not structure:
-- the Quran, vocabulary, audio, memorisation and notification tables exist
-- from the start, empty until their phase.
--
-- Enumerated values are text with a CHECK rather than Postgres enums: adding
-- a value to a CHECK is one migration, and renaming an enum value is worse.
--
-- Every piece of religious or explanatory content (letters, words, verses,
-- translations, audio, lessons) carries a source and a review status. Only
-- APPROVED Quran text and recitation is ever served to learners; teaching
-- content may be published while IN_REVIEW, and the app says so on screen.

CREATE EXTENSION IF NOT EXISTS pgcrypto;

-- ── People ──────────────────────────────────────────────────────────────

CREATE TABLE app_user (
    id              uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    email           text NOT NULL,
    password_hash   text NOT NULL,
    role            text NOT NULL DEFAULT 'LEARNER' CHECK (role IN ('LEARNER', 'ADMIN', 'REVIEWER')),
    failed_logins   int NOT NULL DEFAULT 0,
    locked_until    timestamptz,
    created_at      timestamptz NOT NULL DEFAULT now(),
    last_seen_at    timestamptz
);
-- Case-insensitive uniqueness: "Amina@Example.com" and "amina@example.com" are one person.
CREATE UNIQUE INDEX app_user_email_key ON app_user (lower(email));

CREATE TABLE user_profile (
    user_id             uuid PRIMARY KEY REFERENCES app_user (id) ON DELETE CASCADE,
    display_name        text NOT NULL CHECK (length(display_name) BETWEEN 1 AND 60),
    -- The XP a day has to reach to count as "goal met": 10 casual, 20 regular, 30 serious, 50 intense.
    daily_goal_xp       int NOT NULL DEFAULT 20 CHECK (daily_goal_xp IN (10, 20, 30, 50)),
    -- An IANA zone. A "day" for streaks and goals is the learner's own day, not the server's.
    time_zone           text NOT NULL DEFAULT 'UTC',
    reminders_enabled   boolean NOT NULL DEFAULT true,
    reminder_time       time NOT NULL DEFAULT '19:00',
    -- Phase 4: how often encouragement arrives. DAILY, FEW_PER_WEEK, OFF.
    reminder_frequency  text NOT NULL DEFAULT 'DAILY' CHECK (reminder_frequency IN ('DAILY', 'FEW_PER_WEEK', 'OFF')),
    show_transliteration boolean NOT NULL DEFAULT true,
    updated_at          timestamptz NOT NULL DEFAULT now()
);

-- Rotating refresh tokens. Only a hash is stored: a leaked table can't sign anyone in.
CREATE TABLE refresh_token (
    id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id     uuid NOT NULL REFERENCES app_user (id) ON DELETE CASCADE,
    token_hash  text NOT NULL UNIQUE,
    expires_at  timestamptz NOT NULL,
    revoked_at  timestamptz,
    created_at  timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX refresh_token_user_idx ON refresh_token (user_id);

-- A six-digit code, emailed. Hashed like a password, short-lived, and limited in guesses.
CREATE TABLE password_reset (
    id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id     uuid NOT NULL REFERENCES app_user (id) ON DELETE CASCADE,
    code_hash   text NOT NULL,
    attempts    int NOT NULL DEFAULT 0,
    expires_at  timestamptz NOT NULL,
    used_at     timestamptz,
    created_at  timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX password_reset_user_idx ON password_reset (user_id, created_at DESC);

-- ── Where content comes from, and who has checked it ────────────────────

CREATE TABLE content_source (
    id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    code        text NOT NULL UNIQUE,
    title       text NOT NULL,
    url         text,
    license     text,
    notes       text
);

-- One row per review decision, so the history of who approved what is kept.
CREATE TABLE content_review (
    id              uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    entity_type     text NOT NULL CHECK (entity_type IN ('LETTER', 'VOCABULARY', 'VERSE', 'TRANSLATION', 'AUDIO', 'LESSON', 'UNIT')),
    entity_id       text NOT NULL,
    status          text NOT NULL CHECK (status IN ('IN_REVIEW', 'APPROVED', 'CHANGES_REQUESTED')),
    reviewer_name   text NOT NULL,
    qualification   text,
    notes           text,
    reviewed_at     timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX content_review_entity_idx ON content_review (entity_type, entity_id, reviewed_at DESC);

CREATE TABLE audio_asset (
    id              uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    code            text NOT NULL UNIQUE,
    kind            text NOT NULL CHECK (kind IN ('LETTER', 'SYLLABLE', 'WORD', 'VERSE', 'EXPLANATION')),
    -- A key in object storage (GCS or compatible); the API turns it into a URL.
    storage_key     text NOT NULL,
    mime_type       text NOT NULL DEFAULT 'audio/mpeg',
    duration_ms     int,
    reciter         text,
    license         text NOT NULL,
    source_id       uuid REFERENCES content_source (id),
    review_status   text NOT NULL DEFAULT 'IN_REVIEW' CHECK (review_status IN ('IN_REVIEW', 'APPROVED', 'CHANGES_REQUESTED')),
    created_at      timestamptz NOT NULL DEFAULT now()
);

-- ── Arabic and the Quran ────────────────────────────────────────────────

CREATE TABLE arabic_letter (
    id                  uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    code                text NOT NULL UNIQUE,          -- 'ba', 'ta', ...: what exercises and skills point at
    position            int NOT NULL UNIQUE,           -- 1 to 28, in the traditional (hija'i) order
    letter              text NOT NULL,
    name_arabic         text NOT NULL,
    name                text NOT NULL,                 -- "Bā", "Ḥā"
    transliteration     text NOT NULL,                 -- "b", "ḥ"
    sound_description   text NOT NULL,
    form_isolated       text NOT NULL,
    form_initial        text NOT NULL,
    form_medial         text NOT NULL,
    form_final          text NOT NULL,
    -- False for the six letters (ا د ذ ر ز و) that never join to the letter after them.
    connects_to_next    boolean NOT NULL,
    audio_asset_id      uuid REFERENCES audio_asset (id),
    source_id           uuid REFERENCES content_source (id),
    review_status       text NOT NULL DEFAULT 'IN_REVIEW' CHECK (review_status IN ('IN_REVIEW', 'APPROVED', 'CHANGES_REQUESTED'))
);

CREATE TABLE vocabulary (
    id              uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    code            text NOT NULL UNIQUE,
    arabic          text NOT NULL,
    transliteration text,
    meaning         text NOT NULL,
    root            text,
    -- How many times it occurs in the Quran, from the source's count: what decides teaching order.
    occurrences     int,
    audio_asset_id  uuid REFERENCES audio_asset (id),
    source_id       uuid REFERENCES content_source (id),
    review_status   text NOT NULL DEFAULT 'IN_REVIEW' CHECK (review_status IN ('IN_REVIEW', 'APPROVED', 'CHANGES_REQUESTED'))
);

CREATE TABLE surah (
    number              int PRIMARY KEY CHECK (number BETWEEN 1 AND 114),
    name_arabic         text NOT NULL,
    name_transliterated text NOT NULL,
    name_english        text NOT NULL,
    verse_count         int NOT NULL,
    revelation_place    text CHECK (revelation_place IN ('MECCA', 'MEDINA'))
);

CREATE TABLE verse (
    id              uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    surah_number    int NOT NULL REFERENCES surah (number),
    verse_number    int NOT NULL,
    -- Verbatim from the source. Never edited here: a correction is a new import from the source.
    text_uthmani    text NOT NULL,
    audio_asset_id  uuid REFERENCES audio_asset (id),
    source_id       uuid NOT NULL REFERENCES content_source (id),
    review_status   text NOT NULL DEFAULT 'IN_REVIEW' CHECK (review_status IN ('IN_REVIEW', 'APPROVED', 'CHANGES_REQUESTED')),
    UNIQUE (surah_number, verse_number)
);

CREATE TABLE verse_translation (
    id              uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    verse_id        uuid NOT NULL REFERENCES verse (id) ON DELETE CASCADE,
    language        text NOT NULL,
    translator      text NOT NULL,
    text            text NOT NULL,
    source_id       uuid NOT NULL REFERENCES content_source (id),
    review_status   text NOT NULL DEFAULT 'IN_REVIEW' CHECK (review_status IN ('IN_REVIEW', 'APPROVED', 'CHANGES_REQUESTED')),
    UNIQUE (verse_id, language, translator)
);

-- Word-by-word, for surah study (phase 3).
CREATE TABLE verse_word (
    verse_id        uuid NOT NULL REFERENCES verse (id) ON DELETE CASCADE,
    position        int NOT NULL,
    vocabulary_id   uuid REFERENCES vocabulary (id),
    text_uthmani    text NOT NULL,
    meaning         text,
    PRIMARY KEY (verse_id, position)
);

-- ── The curriculum ──────────────────────────────────────────────────────
-- A course is one learning path: its units in order, each unit's lessons in
-- order. New courses are rows, not code.

CREATE TABLE course (
    id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    slug        text NOT NULL UNIQUE,
    title       text NOT NULL,
    description text,
    position    int NOT NULL,
    published   boolean NOT NULL DEFAULT false
);

CREATE TABLE unit (
    id              uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    course_id       uuid NOT NULL REFERENCES course (id) ON DELETE CASCADE,
    slug            text NOT NULL UNIQUE,
    position        int NOT NULL,
    title           text NOT NULL,
    description     text,
    -- The build phase that brings its lessons. A unit with no published lessons shows as "coming".
    phase           int NOT NULL DEFAULT 1,
    published       boolean NOT NULL DEFAULT false,
    review_status   text NOT NULL DEFAULT 'IN_REVIEW' CHECK (review_status IN ('IN_REVIEW', 'APPROVED', 'CHANGES_REQUESTED')),
    UNIQUE (course_id, position) DEFERRABLE INITIALLY DEFERRED
);

CREATE TABLE lesson (
    id              uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    unit_id         uuid NOT NULL REFERENCES unit (id) ON DELETE CASCADE,
    slug            text NOT NULL UNIQUE,
    position        int NOT NULL,
    title           text NOT NULL,
    description     text,
    kind            text NOT NULL DEFAULT 'LESSON' CHECK (kind IN ('LESSON', 'CHECKPOINT')),
    difficulty      int NOT NULL DEFAULT 1 CHECK (difficulty BETWEEN 1 AND 5),
    xp_reward       int NOT NULL DEFAULT 10 CHECK (xp_reward BETWEEN 0 AND 100),
    published       boolean NOT NULL DEFAULT false,
    source_id       uuid REFERENCES content_source (id),
    review_status   text NOT NULL DEFAULT 'IN_REVIEW' CHECK (review_status IN ('IN_REVIEW', 'APPROVED', 'CHANGES_REQUESTED')),
    -- Bumped by the content loader whenever a lesson's exercises change, so a cached copy on a phone knows it's stale.
    content_version int NOT NULL DEFAULT 1,
    content_hash    text,
    -- Deferrable, so reordering lessons (swapping two positions) can happen inside one transaction.
    UNIQUE (unit_id, position) DEFERRABLE INITIALLY DEFERRED
);

-- One step of a lesson. TEACH is a teaching card (the lesson's content); every
-- other type is an exercise. prompt and answer are JSON because each type
-- shapes them differently; options are rows so the CMS can edit them one by one.
CREATE TABLE exercise (
    id              uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    lesson_id       uuid NOT NULL REFERENCES lesson (id) ON DELETE CASCADE,
    key             text NOT NULL,                 -- stable within its lesson, so a re-import updates rather than duplicates
    position        int NOT NULL,
    type            text NOT NULL CHECK (type IN (
                        'TEACH', 'MULTIPLE_CHOICE', 'LISTEN_SELECT', 'MATCH_PAIRS', 'ARRANGE',
                        'FILL_MISSING', 'LISTEN_REPEAT', 'VERSE_SEQUENCE', 'FLASHCARD', 'READING_COMPREHENSION')),
    prompt          jsonb NOT NULL DEFAULT '{}',
    answer          jsonb NOT NULL DEFAULT '{}',
    explanation     text,
    -- What practising this exercise strengthens: 'letter:ba', 'word:rabb'. Drives mastery and revision.
    skills          text[] NOT NULL DEFAULT '{}',
    audio_asset_id  uuid REFERENCES audio_asset (id),
    retired         boolean NOT NULL DEFAULT false,
    UNIQUE (lesson_id, key)
);
CREATE INDEX exercise_lesson_idx ON exercise (lesson_id, position) WHERE NOT retired;

CREATE TABLE exercise_option (
    id              uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    exercise_id     uuid NOT NULL REFERENCES exercise (id) ON DELETE CASCADE,
    position        int NOT NULL,
    label           text,          -- what a learner reads: "Bā", "b"
    arabic          text,          -- Arabic shown in large type: "ب"
    -- MULTIPLE_CHOICE: the right answer. MATCH_PAIRS: unused.
    is_correct      boolean NOT NULL DEFAULT false,
    -- MATCH_PAIRS: options with the same match_key belong together. ARRANGE: the option's place in the answer.
    match_key       text,
    -- Not deferrable: the content loader upserts options by position, and ON CONFLICT needs a plain unique constraint.
    UNIQUE (exercise_id, position)
);

-- ── A learner's progress ────────────────────────────────────────────────

CREATE TABLE user_lesson_progress (
    user_id             uuid NOT NULL REFERENCES app_user (id) ON DELETE CASCADE,
    lesson_id           uuid NOT NULL REFERENCES lesson (id) ON DELETE CASCADE,
    times_completed     int NOT NULL DEFAULT 0,
    best_accuracy       numeric(5, 4) NOT NULL DEFAULT 0,
    first_completed_at  timestamptz,
    last_completed_at   timestamptz,
    PRIMARY KEY (user_id, lesson_id)
);

-- Every finished lesson or practice session. client_completion_id makes a
-- retried or offline-queued submission count once.
CREATE TABLE lesson_completion (
    id                      uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id                 uuid NOT NULL REFERENCES app_user (id) ON DELETE CASCADE,
    lesson_id               uuid REFERENCES lesson (id) ON DELETE SET NULL,
    kind                    text NOT NULL CHECK (kind IN ('LESSON', 'PRACTICE')),
    client_completion_id    text NOT NULL,
    completed_at            timestamptz NOT NULL,
    local_day               date NOT NULL,
    exercises               int NOT NULL,
    mistakes                int NOT NULL,
    accuracy                numeric(5, 4) NOT NULL,
    xp_earned               int NOT NULL,
    UNIQUE (user_id, client_completion_id)
);
CREATE INDEX lesson_completion_user_day_idx ON lesson_completion (user_id, local_day);

CREATE TABLE user_exercise_attempt (
    id              bigserial PRIMARY KEY,
    completion_id   uuid NOT NULL REFERENCES lesson_completion (id) ON DELETE CASCADE,
    user_id         uuid NOT NULL REFERENCES app_user (id) ON DELETE CASCADE,
    exercise_id     uuid NOT NULL REFERENCES exercise (id) ON DELETE CASCADE,
    attempt_number  int NOT NULL,
    correct         boolean NOT NULL,
    answer          jsonb NOT NULL,
    created_at      timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX user_exercise_attempt_user_idx ON user_exercise_attempt (user_id, exercise_id);

-- The ledger behind every XP total: nothing changes XP except a row here.
CREATE TABLE xp_transaction (
    id          bigserial PRIMARY KEY,
    user_id     uuid NOT NULL REFERENCES app_user (id) ON DELETE CASCADE,
    amount      int NOT NULL,
    reason      text NOT NULL CHECK (reason IN ('LESSON', 'LESSON_REPEAT', 'PERFECT_BONUS', 'PRACTICE', 'DAILY_CHALLENGE', 'ACHIEVEMENT')),
    reference   text,
    local_day   date NOT NULL,
    created_at  timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX xp_transaction_user_day_idx ON xp_transaction (user_id, local_day);

-- One row per day a learner learned something: streaks are runs of these.
CREATE TABLE streak_day (
    user_id     uuid NOT NULL REFERENCES app_user (id) ON DELETE CASCADE,
    day         date NOT NULL,
    xp          int NOT NULL DEFAULT 0,
    completions int NOT NULL DEFAULT 0,
    PRIMARY KEY (user_id, day)
);

-- The day's goal as it was that day (changing the goal doesn't rewrite history), and the day's challenge.
CREATE TABLE daily_goal (
    user_id                 uuid NOT NULL REFERENCES app_user (id) ON DELETE CASCADE,
    day                     date NOT NULL,
    goal_xp                 int NOT NULL,
    met_at                  timestamptz,
    challenge_code          text NOT NULL,
    challenge_completed_at  timestamptz,
    PRIMARY KEY (user_id, day)
);

CREATE TABLE achievement (
    code            text PRIMARY KEY,
    title           text NOT NULL,
    description     text NOT NULL,
    icon            text NOT NULL,
    -- What earns it: LESSONS_COMPLETED, UNIT_COMPLETED, STREAK_DAYS, TOTAL_XP, PERFECT_LESSONS,
    -- PRACTICE_SESSIONS, SURAHS_COMPLETED, WORDS_LEARNED, RECITATION_PRACTICES.
    criteria_type   text NOT NULL,
    threshold       int NOT NULL,
    -- For UNIT_COMPLETED: which unit.
    criteria_ref    text,
    position        int NOT NULL
);

CREATE TABLE user_achievement (
    user_id     uuid NOT NULL REFERENCES app_user (id) ON DELETE CASCADE,
    code        text NOT NULL REFERENCES achievement (code),
    earned_at   timestamptz NOT NULL DEFAULT now(),
    PRIMARY KEY (user_id, code)
);

-- How well a learner knows one skill ('letter:ba'): what "letters mastered" counts.
CREATE TABLE user_skill (
    user_id         uuid NOT NULL REFERENCES app_user (id) ON DELETE CASCADE,
    skill           text NOT NULL,
    attempts        int NOT NULL DEFAULT 0,
    correct         int NOT NULL DEFAULT 0,
    last_seen_at    timestamptz NOT NULL DEFAULT now(),
    PRIMARY KEY (user_id, skill)
);

-- Spaced repetition: when each skill (and, from phase 3, each memorised verse) is next due.
CREATE TABLE revision_schedule (
    user_id         uuid NOT NULL REFERENCES app_user (id) ON DELETE CASCADE,
    item            text NOT NULL,                 -- 'letter:ba', 'verse:1:1'
    repetitions     int NOT NULL DEFAULT 0,
    ease            numeric(4, 2) NOT NULL DEFAULT 2.50,
    interval_days   int NOT NULL DEFAULT 0,
    due_at          timestamptz NOT NULL,
    last_reviewed_at timestamptz NOT NULL,
    PRIMARY KEY (user_id, item)
);
CREATE INDEX revision_schedule_due_idx ON revision_schedule (user_id, due_at);

-- Phase 3: which verses a learner is memorising, and how well.
CREATE TABLE memorisation_record (
    user_id         uuid NOT NULL REFERENCES app_user (id) ON DELETE CASCADE,
    verse_id        uuid NOT NULL REFERENCES verse (id) ON DELETE CASCADE,
    status          text NOT NULL DEFAULT 'LEARNING' CHECK (status IN ('LEARNING', 'MEMORISED')),
    strength        int NOT NULL DEFAULT 0 CHECK (strength BETWEEN 0 AND 5),
    started_at      timestamptz NOT NULL DEFAULT now(),
    last_reviewed_at timestamptz,
    PRIMARY KEY (user_id, verse_id)
);

-- Phase 4: reminders and encouragement, sent and in-app.
CREATE TABLE notification (
    id              uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id         uuid NOT NULL REFERENCES app_user (id) ON DELETE CASCADE,
    kind            text NOT NULL CHECK (kind IN ('DAILY_REMINDER', 'STREAK_REMINDER', 'REVISION_DUE', 'NEW_LESSON', 'GOAL_MET', 'ENCOURAGEMENT')),
    title           text NOT NULL,
    body            text NOT NULL,
    scheduled_for   timestamptz NOT NULL,
    sent_at         timestamptz,
    read_at         timestamptz
);
CREATE INDEX notification_due_idx ON notification (scheduled_for) WHERE sent_at IS NULL;

-- Phase 4: what administrators changed, for accountability.
CREATE TABLE admin_audit (
    id          bigserial PRIMARY KEY,
    admin_id    uuid REFERENCES app_user (id) ON DELETE SET NULL,
    action      text NOT NULL,
    entity_type text NOT NULL,
    entity_id   text NOT NULL,
    details     jsonb,
    created_at  timestamptz NOT NULL DEFAULT now()
);
