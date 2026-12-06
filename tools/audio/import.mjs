// Imports a batch of recordings: `node tools/audio/import.mjs <manifest.json>`.
//
// For each clip it trims the silence at both ends, evens out the loudness, encodes a small mono MP3, and names the
// file by its content hash in media/audio/, so a file never changes once published and can be cached for good. It
// then writes backend/src/main/resources/content/audio-<pack>.json, which the API loads on start. A clip whose file
// changed goes back to review; an unchanged one keeps its review.
//
// The manifest (paths relative to it):
// {
//   "pack": "letters",                            -> audio-letters.json
//   "source": { "code", "title", "url", "license", "notes" },
//   "reciter": "Name of the reader",
//   "license": "Terms the recordings are used under",
//   "placeholder": false,                         -> true only for stand-in voices (see make-placeholders.mjs)
//   "clips": [ { "code": "letter:alif", "kind": "LETTER", "file": "alif.wav", "text": "ألف" } ]
// }
//
// Needs ffmpeg and ffprobe on the PATH.

import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, mkdtempSync, readFileSync, renameSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '../..');
const mediaDir = join(root, 'media/audio');
const contentDir = join(root, 'backend/src/main/resources/content');

const KINDS = ['LETTER', 'SYLLABLE', 'WORD', 'VERSE', 'EXPLANATION'];
// How long a clip of each kind may be, in seconds: anything outside is almost certainly a wrong or broken file.
const LENGTHS = { LETTER: [0.2, 6], SYLLABLE: [0.2, 6], WORD: [0.2, 10], VERSE: [0.5, 600], EXPLANATION: [0.5, 600] };

export function importClips(manifestPath) {
  const manifest = JSON.parse(readFileSync(manifestPath, 'utf8'));
  const base = dirname(resolve(manifestPath));
  const problems = [];
  for (const field of ['pack', 'source', 'license', 'clips']) if (!manifest[field]) problems.push(`the manifest has no "${field}"`);
  if (manifest.pack && !/^[a-z0-9-]+$/.test(manifest.pack)) problems.push('"pack" must be lower-case letters, digits and dashes');
  const codes = new Set();
  for (const [i, clip] of (manifest.clips ?? []).entries()) {
    const where = `clip ${i + 1} (${clip.code ?? 'no code'})`;
    if (!/^[a-z]+:[a-z0-9_:-]+$/.test(clip.code ?? '')) problems.push(`${where}: a code looks like "letter:alif"`);
    if (codes.has(clip.code)) problems.push(`${where}: the code is used twice`);
    codes.add(clip.code);
    if (!KINDS.includes(clip.kind)) problems.push(`${where}: kind must be one of ${KINDS.join(', ')}`);
    if (!clip.file || !existsSync(join(base, clip.file))) problems.push(`${where}: file ${clip.file} not found`);
  }
  if (problems.length) throw new Error(`Nothing imported:\n  ${problems.join('\n  ')}`);

  const work = mkdtempSync(join(tmpdir(), 'quranlingo-audio-'));
  const clips = [];
  try {
    for (const clip of manifest.clips) {
      const out = join(work, 'clip.mp3');
      execFileSync('ffmpeg', [
        '-hide_banner', '-loglevel', 'error', '-y', '-i', join(base, clip.file),
        // Trim silence from the start, then (reversed) from the end; even the loudness; a short tail so it doesn't clip.
        '-af', [
          'silenceremove=start_periods=1:start_threshold=-45dB:start_silence=0.05',
          'areverse', 'silenceremove=start_periods=1:start_threshold=-45dB:start_silence=0.08', 'areverse',
          'loudnorm=I=-16:TP=-1.5:LRA=11', 'apad=pad_dur=0.12',
        ].join(','),
        '-ac', '1', '-ar', '44100', '-c:a', 'libmp3lame', '-b:a', '64k',
        '-map_metadata', '-1', '-fflags', '+bitexact', '-flags:a', '+bitexact', '-id3v2_version', '0', '-write_xing', '0', out,
      ]);
      const bytes = readFileSync(out);
      const sha256 = createHash('sha256').update(bytes).digest('hex');
      const seconds = Number(execFileSync('ffprobe', ['-v', 'error', '-show_entries', 'format=duration', '-of', 'csv=p=0', out]).toString().trim());
      const [min, max] = LENGTHS[clip.kind];
      if (!(seconds >= min && seconds <= max)) throw new Error(`${clip.code}: ${seconds.toFixed(2)}s after trimming, outside ${min}–${max}s. Is it the right file, and not silent?`);
      const storageKey = `${sha256.slice(0, 20)}.mp3`;
      if (!existsSync(join(mediaDir, storageKey))) renameSync(out, join(mediaDir, storageKey));
      clips.push({
        code: clip.code,
        kind: clip.kind,
        text: clip.text ?? null,
        storageKey,
        mimeType: 'audio/mpeg',
        durationMs: Math.round(seconds * 1000),
        sizeBytes: bytes.length,
        sha256,
        reciter: clip.reciter ?? manifest.reciter ?? null,
        license: manifest.license,
        source: manifest.source.code,
        placeholder: manifest.placeholder === true,
      });
    }
  } finally {
    rmSync(work, { recursive: true, force: true });
  }

  clips.sort((a, b) => a.code.localeCompare(b.code));
  const packFile = join(contentDir, `audio-${manifest.pack}.json`);
  writeFileSync(packFile, JSON.stringify({ version: 1, sources: [manifest.source], audio: clips }, null, 2) + '\n');
  const kb = clips.reduce((n, c) => n + c.sizeBytes, 0) / 1024;
  console.log(`Imported ${clips.length} clips (${kb.toFixed(0)} KB) into media/audio, and wrote ${packFile.slice(root.length + 1)}.`);
  missingClips(new Set(clips.map((c) => c.code)));
  return clips;
}

/** Says which clips the lessons ask for that no audio pack provides: those exercises stay out of lessons until then. */
export function missingClips(extra = new Set()) {
  const wanted = new Set();
  const provided = new Set(extra);
  for (const file of execFileSync('ls', [contentDir]).toString().split('\n').filter((f) => f.endsWith('.json'))) {
    const pack = JSON.parse(readFileSync(join(contentDir, file), 'utf8'));
    for (const clip of pack.audio ?? []) provided.add(clip.code);
    for (const lessons of Object.values(pack.lessons ?? {})) for (const l of lessons) for (const e of l.exercises) if (e.prompt?.audio) wanted.add(e.prompt.audio);
  }
  const missing = [...wanted].filter((c) => !provided.has(c));
  console.log(missing.length ? `Clips the lessons ask for that no pack has yet (${missing.length}): ${missing.join(', ')}` : 'Every clip the lessons ask for is provided.');
  return missing;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  if (!process.argv[2]) {
    console.error('Usage: node tools/audio/import.mjs <manifest.json>');
    process.exit(2);
  }
  try {
    importClips(process.argv[2]);
  } catch (e) {
    console.error(e.message);
    process.exit(1);
  }
}
