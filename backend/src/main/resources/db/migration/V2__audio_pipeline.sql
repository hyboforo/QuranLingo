-- The audio pipeline (tools/audio): each clip's checksum and size, what it says, and whether it is a placeholder.
-- A placeholder is a stand-in voice for building and testing the app. It can never be approved, and the API only
-- plays one where quranlingo.audio.allow-placeholders is on (never in production).
ALTER TABLE audio_asset
    ADD COLUMN sha256      text,
    ADD COLUMN size_bytes  int,
    ADD COLUMN spoken_text text,
    ADD COLUMN placeholder boolean NOT NULL DEFAULT false,
    ADD COLUMN updated_at  timestamptz NOT NULL DEFAULT now(),
    ADD CONSTRAINT audio_placeholder_never_approved CHECK (NOT (placeholder AND review_status = 'APPROVED'));
