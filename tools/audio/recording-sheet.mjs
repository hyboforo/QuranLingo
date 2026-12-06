// Writes what a reader needs for a recording session: `node tools/audio/recording-sheet.mjs <out-folder>`.
//
// It lists every clip the lessons ask for, with the Arabic to read and the file name to save it as, and writes a
// manifest ready for import.mjs once the files are in that folder: fill in the reader's name, the licence and the
// source, then run `node tools/audio/import.mjs <out-folder>/manifest.json`.

import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const out = process.argv[2];
if (!out) {
  console.error('Usage: node tools/audio/recording-sheet.mjs <out-folder>');
  process.exit(2);
}
const root = resolve(dirname(fileURLToPath(import.meta.url)), '../..');
const course = JSON.parse(readFileSync(join(root, 'backend/src/main/resources/content/course-quran-reading.json'), 'utf8'));
const letters = new Map(course.letters.map((l) => [`letter:${l.code}`, l]));
const wanted = new Set();
for (const lessons of Object.values(course.lessons)) for (const l of lessons) for (const e of l.exercises) if (e.prompt?.audio) wanted.add(e.prompt.audio);

const clips = [...wanted]
  .map((code) => ({ code, letter: letters.get(code) }))
  .sort((a, b) => (a.letter?.position ?? 99) - (b.letter?.position ?? 99))
  .map(({ code, letter }, i) => ({
    code,
    kind: 'LETTER',
    file: `${String(i + 1).padStart(2, '0')}-${code.replace(/[^a-z0-9_]/g, '-')}.wav`,
    text: letter?.nameArabic ?? '',
    say: letter ? `${letter.name}: say the letter's name, ${letter.nameArabic}` : code,
  }));

mkdirSync(out, { recursive: true });
const sheet = [
  '# QuranLingo recording sheet',
  '',
  'Read each line once, clearly and at a natural teaching pace, with a short pause before and after.',
  'Record in a quiet room, mono, 44.1 or 48 kHz, as WAV. Save each take under the file name shown.',
  'Silence at the ends is trimmed and the loudness evened out on import.',
  '',
  '| # | Read | Arabic | Save as |',
  '| --- | --- | --- | --- |',
  ...clips.map((c, i) => `| ${i + 1} | ${c.say} | ${c.text} | \`${c.file}\` |`),
  '',
].join('\n');
writeFileSync(join(out, 'recording-sheet.md'), sheet);
writeFileSync(
  join(out, 'manifest.json'),
  JSON.stringify(
    {
      pack: 'letters',
      source: { code: 'letters-recording-1', title: 'Letter names read by <reader>', url: null, license: '<the terms agreed with the reader>', notes: null },
      reciter: '<reader name>',
      license: '<the terms agreed with the reader>',
      placeholder: false,
      clips: clips.map(({ say, ...c }) => c),
    },
    null,
    2,
  ) + '\n',
);
console.log(`Wrote ${clips.length} lines to ${join(out, 'recording-sheet.md')} and a manifest to fill in.`);
