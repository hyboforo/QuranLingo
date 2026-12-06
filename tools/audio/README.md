# Audio pipeline

Every clip the app plays goes through here: recorded, imported, reviewed, and only then heard by learners.

```
record (WAV) ──► import.mjs ──► media/audio/<hash>.mp3 + content/audio-<pack>.json ──► API loads it (IN_REVIEW)
                                                                                         │
                         learners hear it ◄── APPROVED ◄── a reviewer listens in the app ◄┘
```

## Recording the real clips

1. Make the recording sheet and a manifest:

   ```bash
   node tools/audio/recording-sheet.mjs ~/recordings/letters
   ```

2. The reader records each line in `recording-sheet.md` as WAV (mono, 44.1 or 48 kHz, quiet room) and saves it
   under the name shown, in the same folder.
3. Fill in `manifest.json`: the reader's name, the terms they agreed to (`license`) and the `source`.
4. Import (needs ffmpeg):

   ```bash
   node tools/audio/import.mjs ~/recordings/letters/manifest.json
   ```

   This trims silence, evens out the loudness, encodes 64 kbps mono MP3, names each file by its content hash in
   `media/audio/`, and writes `backend/src/main/resources/content/audio-letters.json`. It refuses a manifest with
   missing files, bad codes or clips of an implausible length, and lists any clip the lessons still need.
5. Commit both, deploy, and have a reviewer approve each clip: **Profile → Review audio** in the app (accounts with
   the `REVIEWER` or `ADMIN` role). A clip whose file changes later goes back to review.

## The placeholder voice

`node tools/audio/make-placeholders.mjs` (needs espeak-ng) makes a synthetic stand-in for every clip, so the audio
features can be built and tested before real recordings exist. It is **not recitation** and never reaches learners:

- the API plays placeholders only when `QURANLINGO_AUDIO_PLACEHOLDERS=true` (off by default; on in docker-compose);
- the app labels every placeholder clip "Placeholder voice · not a reciter";
- the database refuses to approve one;
- a placeholder never replaces a real recording with the same code.

## Hosting

Locally the API serves `media/audio/` at `/media/audio/`. In production, copy the folder to a bucket or CDN (file
names never change, so cache them for good) and set `QURANLINGO_AUDIO_BASE_URL` to its public URL.
