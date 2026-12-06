// Makes the stand-in voice: `node tools/audio/make-placeholders.mjs`.
//
// A synthetic voice (espeak-ng) says each clip the lessons ask for, so the audio features can be built and tested
// before a qualified reader records the real clips. These are NOT recitation and must never reach learners: the pack
// marks every clip as a placeholder, the API plays placeholders only where quranlingo.audio.allow-placeholders is on,
// the app labels them, and the database refuses to approve one.
//
// The real recordings replace them by importing a manifest with the same clip codes (see README in this folder).
//
// Needs espeak-ng (apt install espeak-ng), ffmpeg and ffprobe.

import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { importClips } from './import.mjs';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '../..');
const course = JSON.parse(readFileSync(join(root, 'backend/src/main/resources/content/course-quran-reading.json'), 'utf8'));
const letters = new Map(course.letters.map((l) => [`letter:${l.code}`, l]));

const wanted = new Set();
for (const lessons of Object.values(course.lessons)) for (const l of lessons) for (const e of l.exercises) if (e.prompt?.audio) wanted.add(e.prompt.audio);

const work = mkdtempSync(join(tmpdir(), 'quranlingo-placeholders-'));
try {
  const clips = [...wanted].sort().map((code) => {
    const letter = letters.get(code);
    if (!letter) throw new Error(`No placeholder text for ${code}: only letter clips are made so far.`);
    const file = `${code.replace(/[^a-z0-9_]/g, '-')}.wav`;
    execFileSync('espeak-ng', ['-v', 'ar', '-s', '110', '-w', join(work, file), letter.nameArabic]);
    return { code, kind: 'LETTER', file, text: letter.nameArabic };
  });
  const manifest = {
    pack: 'placeholder-letters',
    source: {
      code: 'placeholder-voice',
      title: 'Placeholder voice (espeak-ng speech synthesis): for development only, not recitation',
      url: 'https://github.com/espeak-ng/espeak-ng',
      license: 'Synthetic speech generated for testing; never shown to learners',
      notes: 'Stand-in until a qualified reader records the letter names. Pronunciation is approximate and must not be learned from.',
    },
    reciter: 'Placeholder voice (synthetic)',
    license: 'Synthetic placeholder, development only',
    placeholder: true,
    clips,
  };
  writeFileSync(join(work, 'manifest.json'), JSON.stringify(manifest, null, 2));
  importClips(join(work, 'manifest.json'));
} finally {
  rmSync(work, { recursive: true, force: true });
}
