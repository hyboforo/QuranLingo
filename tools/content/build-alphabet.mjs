// Builds backend/src/main/resources/content/course-quran-reading.json: the course, its units, the 28 letters, the
// Unit 1 lessons and the achievements. Run with `node tools/content/build-alphabet.mjs`; the output is committed, so
// the JSON is what a reviewer reads and what the server loads.
//
// Exercises are generated from the letter table rather than written by hand, so every lesson follows the same
// teaching pattern and a correction to a letter reaches every exercise that uses it. The shuffle is seeded: running
// this twice gives the same file, and a diff shows only real changes.
//
// Nothing here is Quranic text. The letter names, order, forms and the six non-joining letters are standard. The
// sound descriptions are plain-English approximations for absolute beginners, and are marked IN_REVIEW until a
// qualified teacher approves them.

import { writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const TATWEEL = 'ـ';

/** [code, letter, Arabic name, name, transliteration, short hint, description, connects to the next letter] */
const LETTERS = [
  ['alif', 'ا', 'ألف', 'Alif', 'ā', 'long "aa", as in "father"', 'Alif carries a long "aa" sound, as in "father". It is also the seat of the hamza, a short catch in the throat, which later lessons cover.', false],
  ['ba', 'ب', 'باء', 'Bā', 'b', '"b", as in "bed"', 'Like the "b" in "bed".', true],
  ['ta', 'ت', 'تاء', 'Tā', 't', '"t", as in "tea"', 'Like the "t" in "tea", but lighter: the tip of the tongue touches the back of the top front teeth.', true],
  ['tha', 'ث', 'ثاء', 'Thā', 'th', '"th", as in "think"', 'Like the "th" in "think": the tip of the tongue between the teeth, with no voice.', true],
  ['jim', 'ج', 'جيم', 'Jīm', 'j', '"j", as in "jam"', 'Like the "j" in "jam".', true],
  ['ha_heavy', 'ح', 'حاء', 'Ḥā', 'ḥ', 'a breathy "h" from the throat', 'A strong, breathy "h" made in the middle of the throat. English has no equivalent: it is stronger than the "h" in "house". Listen to a teacher to learn it well.', true],
  ['kha', 'خ', 'خاء', 'Khā', 'kh', '"ch", as in Scottish "loch"', 'A rough sound from the top of the throat, like the "ch" in the Scottish "loch".', true],
  ['dal', 'د', 'دال', 'Dāl', 'd', '"d", as in "door"', 'Like the "d" in "door".', false],
  ['dhal', 'ذ', 'ذال', 'Dhāl', 'dh', '"th", as in "this"', 'Like the "th" in "this": the tip of the tongue between the teeth, with voice.', false],
  ['ra', 'ر', 'راء', 'Rā', 'r', 'a rolled "r"', 'A rolled "r", made with a light tap of the tongue.', false],
  ['zay', 'ز', 'زاي', 'Zāy', 'z', '"z", as in "zoo"', 'Like the "z" in "zoo".', false],
  ['sin', 'س', 'سين', 'Sīn', 's', '"s", as in "sun"', 'Like the "s" in "sun".', true],
  ['shin', 'ش', 'شين', 'Shīn', 'sh', '"sh", as in "shoe"', 'Like the "sh" in "shoe".', true],
  ['sad', 'ص', 'صاد', 'Ṣād', 'ṣ', 'a heavy "s"', 'A heavy "s": said with the back of the tongue raised, which gives it a fuller, deeper sound. English has no equivalent.', true],
  ['dad', 'ض', 'ضاد', 'Ḍād', 'ḍ', 'a heavy "d"', 'A heavy "d", made with the side of the tongue and the back of the tongue raised. It is one of the hardest letters to say, so learn it from a teacher.', true],
  ['ta_heavy', 'ط', 'طاء', 'Ṭā', 'ṭ', 'a heavy "t"', 'A heavy "t": said with the back of the tongue raised, which gives it a fuller, deeper sound.', true],
  ['dha_heavy', 'ظ', 'ظاء', 'Ẓā', 'ẓ', 'a heavy "th", as in "this"', 'A heavy version of the "th" in "this": the tip of the tongue between the teeth, with the back of the tongue raised.', true],
  ['ayn', 'ع', 'عين', 'ʿAyn', 'ʿ', 'a voiced sound from the throat', 'A voiced sound made by tightening the middle of the throat. English has no equivalent: listen to a teacher to learn it.', true],
  ['ghayn', 'غ', 'غين', 'Ghayn', 'gh', 'like a French "r"', 'A gargled sound from the top of the throat, close to the French "r".', true],
  ['fa', 'ف', 'فاء', 'Fā', 'f', '"f", as in "fish"', 'Like the "f" in "fish".', true],
  ['qaf', 'ق', 'قاف', 'Qāf', 'q', 'a deep "k" from the back of the throat', 'A deep "k" made further back, where the back of the tongue meets the soft palate. It is not the same as Kāf.', true],
  ['kaf', 'ك', 'كاف', 'Kāf', 'k', '"k", as in "kite"', 'Like the "k" in "kite".', true],
  ['lam', 'ل', 'لام', 'Lām', 'l', '"l", as in "lamp"', 'Like the "l" in "lamp".', true],
  ['mim', 'م', 'ميم', 'Mīm', 'm', '"m", as in "moon"', 'Like the "m" in "moon".', true],
  ['nun', 'ن', 'نون', 'Nūn', 'n', '"n", as in "noon"', 'Like the "n" in "noon".', true],
  ['ha', 'ه', 'هاء', 'Hā', 'h', '"h", as in "house"', 'Like the "h" in "house": a light breath. Not the same as the heavier Ḥā.', true],
  ['waw', 'و', 'واو', 'Wāw', 'w', '"w", as in "water"', 'Like the "w" in "water". It can also carry a long "oo" sound, which the vowel lessons cover.', false],
  ['ya', 'ي', 'ياء', 'Yā', 'y', '"y", as in "yes"', 'Like the "y" in "yes". It can also carry a long "ee" sound, which the vowel lessons cover.', true],
].map(([code, letter, nameArabic, name, transliteration, hint, soundDescription, connectsToNext], i) => ({
  code,
  position: i + 1,
  letter,
  nameArabic,
  name,
  transliteration,
  hint,
  soundDescription,
  connectsToNext,
  forms: {
    isolated: letter,
    initial: connectsToNext ? letter + TATWEEL : letter,
    medial: connectsToNext ? TATWEEL + letter + TATWEEL : TATWEEL + letter,
    final: TATWEEL + letter,
  },
}));

const byCode = Object.fromEntries(LETTERS.map((l) => [l.code, l]));

/** Letters a beginner mixes up: the first distractors offered, so the exercises teach the differences that matter. */
const LOOK_ALIKES = [
  ['ba', 'ta', 'tha', 'nun', 'ya'],
  ['jim', 'ha_heavy', 'kha'],
  ['dal', 'dhal'],
  ['ra', 'zay', 'waw'],
  ['sin', 'shin'],
  ['sad', 'dad'],
  ['ta_heavy', 'dha_heavy'],
  ['ayn', 'ghayn'],
  ['fa', 'qaf'],
  ['ha', 'ha_heavy'],
  ['kaf', 'lam'],
];
const SOUND_ALIKES = [['ha', 'ha_heavy'], ['qaf', 'kaf'], ['sin', 'sad'], ['ta', 'ta_heavy'], ['dal', 'dad'], ['dhal', 'dha_heavy', 'zay']];

/** Mulberry32: a small seeded generator, so every run shuffles the same way. */
function rng(seed) {
  let a = seed;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const random = rng(20261206);
const shuffle = (items) => {
  const out = [...items];
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    [out[i], out[j]] = [out[j], out[i]];
  }
  return out;
};

/** Three wrong answers for [code]: its look-alikes (or sound-alikes) first, then letters the learner has met. */
function distractors(code, pool, groups) {
  const alikes = groups.filter((g) => g.includes(code)).flat().filter((c) => c !== code);
  const fromPool = shuffle(pool.filter((c) => c !== code && !alikes.includes(c)));
  const others = shuffle(LETTERS.map((l) => l.code).filter((c) => c !== code && !alikes.includes(c) && !fromPool.includes(c)));
  return [...new Set([...alikes, ...fromPool, ...others])].slice(0, 3);
}

const teach = (l) => ({
  key: `teach-${l.code}`,
  type: 'TEACH',
  prompt: {
    title: `Meet ${l.name}`,
    arabic: l.letter,
    subtitle: `${l.nameArabic} · ${l.name} · sounds like ${l.hint}`,
    body: l.soundDescription,
    forms: l.forms,
    note: l.connectsToNext ? null : `${l.name} never joins to the letter after it.`,
    // The clip of the letter's name. Optional here: the card shows a play button only once the clip can be played.
    audio: `letter:${l.code}`,
  },
  skills: [`letter:${l.code}`],
  options: [],
});

const nameQuestion = (l, pool) => ({
  key: `name-${l.code}`,
  type: 'MULTIPLE_CHOICE',
  prompt: { instruction: 'What is this letter called?', arabic: l.letter },
  explanation: `This is ${l.name} (${l.nameArabic}). It sounds like ${l.hint}.`,
  skills: [`letter:${l.code}`],
  options: shuffle([l.code, ...distractors(l.code, pool, LOOK_ALIKES)]).map((c) => ({ label: byCode[c].name, correct: c === l.code })),
});

const findQuestion = (l, pool) => ({
  key: `find-${l.code}`,
  type: 'MULTIPLE_CHOICE',
  prompt: { instruction: `Which one is ${l.name}?` },
  explanation: `${l.name} is ${l.letter}.${lookAlikeTip(l.code)}`,
  skills: [`letter:${l.code}`],
  options: shuffle([l.code, ...distractors(l.code, pool, LOOK_ALIKES)]).map((c) => ({ arabic: byCode[c].letter, correct: c === l.code })),
});

const soundQuestion = (l, pool) => ({
  key: `sound-${l.code}`,
  type: 'MULTIPLE_CHOICE',
  prompt: { instruction: 'Which sound does this letter make?', arabic: l.letter },
  explanation: `${l.name} sounds like ${l.hint}.`,
  skills: [`letter:${l.code}`],
  options: shuffle([l.code, ...distractors(l.code, pool, SOUND_ALIKES)]).map((c) => ({ label: byCode[c].hint, correct: c === l.code })),
});

const matchPairs = (key, codes) => ({
  key,
  type: 'MATCH_PAIRS',
  prompt: { instruction: 'Match each letter to its name' },
  skills: codes.map((c) => `letter:${c}`),
  options: [
    ...shuffle(codes).map((c) => ({ arabic: byCode[c].letter, matchKey: c })),
    ...shuffle(codes).map((c) => ({ label: byCode[c].name, matchKey: c })),
  ],
});

const arrange = (key, codes) => ({
  key,
  type: 'ARRANGE',
  prompt: { instruction: 'Put these letters in alphabetical order, starting from the right', direction: 'rtl' },
  explanation: `In order: ${codes.map((c) => `${byCode[c].letter} ${byCode[c].name}`).join(', ')}.`,
  skills: codes.map((c) => `letter:${c}`),
  // match_key is each tile's place in the answer, counting from 0.
  options: shuffle(codes.map((c, i) => ({ arabic: byCode[c].letter, matchKey: String(i) }))),
});

// Listening exercises have their own seeded shuffle, so adding them left every earlier exercise exactly as it was.
const shuffleAudio = (() => {
  const random = rng(3);
  return (items) => {
    const out = [...items];
    for (let i = out.length - 1; i > 0; i--) {
      const j = Math.floor(random() * (i + 1));
      [out[i], out[j]] = [out[j], out[i]];
    }
    return out;
  };
})();

/**
 * Hear a letter's name and pick the letter. It needs its clip: until the clip is approved (or, locally, a placeholder
 * is allowed), the server leaves the exercise out of the lesson.
 */
const listenQuestion = (l, pool) => ({
  key: `listen-${l.code}`,
  type: 'LISTEN_SELECT',
  prompt: { instruction: 'Which letter did you hear?', audio: `letter:${l.code}` },
  explanation: `That was ${l.name} (${l.nameArabic}): ${l.letter}.`,
  skills: [`letter:${l.code}`],
  options: shuffleAudio([l.code, ...shuffleAudio(pool.filter((c) => c !== l.code)).slice(0, 3)]).map((c) => ({ arabic: byCode[c].letter, correct: c === l.code })),
});

/** Hear the letter, say it, compare: the learner judges it, since no app can fairly grade recitation. */
const repeatAfter = (l) => ({
  key: `repeat-${l.code}`,
  type: 'LISTEN_REPEAT',
  prompt: { instruction: 'Listen, then say it yourself', arabic: l.letter, audio: `letter:${l.code}` },
  explanation: `${l.name} sounds like ${l.hint}.`,
  skills: [`letter:${l.code}`],
  options: [],
});

function lookAlikeTip(code) {
  const tips = {
    ba: ' One dot below.', ta: ' Two dots above.', tha: ' Three dots above.', nun: ' One dot above, in a deeper bowl.', ya: ' Two dots below.',
    jim: ' One dot inside.', ha_heavy: ' No dots.', kha: ' One dot above.', dal: ' No dot.', dhal: ' One dot above.',
    ra: ' No dot.', zay: ' One dot above.', sin: ' No dots.', shin: ' Three dots above.', sad: ' No dot.', dad: ' One dot above.',
    ta_heavy: ' No dot.', dha_heavy: ' One dot above.', ayn: ' No dot.', ghayn: ' One dot above.', fa: ' One dot above.', qaf: ' Two dots above.',
  };
  return tips[code] ?? '';
}

/** One teaching lesson: meet each new letter, then recognise, name and hear it, then a match, then a look back. */
function letterLesson(position, slug, title, codes, seen) {
  const pool = [...seen, ...codes];
  const letters = codes.map((c) => byCode[c]);
  const steps = [];
  for (const l of letters) steps.push(teach(l), nameQuestion(l, pool));
  // Five new letters already make a long lesson: two find questions keep it to twelve exercises.
  steps.push(...shuffle(letters).slice(0, letters.length >= 5 ? 2 : 3).map((l) => findQuestion(l, pool)));
  steps.push(...shuffle(letters).slice(0, 2).map((l) => soundQuestion(l, pool)));
  steps.push(matchPairs('match', codes.slice(0, 4)));
  const review = shuffle(seen).slice(0, 2);
  steps.push(...review.map((c) => ({ ...findQuestion(byCode[c], pool), key: `review-${c}` })));
  // Listening comes last, so these steps can be left out (no clip yet) without moving any other step.
  const heard = shuffleAudio(letters).slice(0, 2);
  steps.push(...heard.map((l) => listenQuestion(l, pool)), repeatAfter(heard[0]));
  return {
    slug,
    position,
    title,
    description: `${letters.map((l) => `${l.letter} ${l.name}`).join(' · ')}`,
    kind: 'LESSON',
    difficulty: 1,
    xpReward: 10,
    exercises: steps.map((s, i) => ({ ...s, position: i + 1 })),
  };
}

const GROUPS = [
  ['alphabet-1', 'Alif to Thā', ['alif', 'ba', 'ta', 'tha']],
  ['alphabet-2', 'Jīm, Ḥā and Khā', ['jim', 'ha_heavy', 'kha']],
  ['alphabet-3', 'Dāl to Zāy', ['dal', 'dhal', 'ra', 'zay']],
  ['alphabet-4', 'Sīn to Ḍād', ['sin', 'shin', 'sad', 'dad']],
  ['alphabet-5', 'Ṭā to Ghayn', ['ta_heavy', 'dha_heavy', 'ayn', 'ghayn']],
  ['alphabet-6', 'Fā to Lām', ['fa', 'qaf', 'kaf', 'lam']],
  ['alphabet-7', 'Mīm to Yā', ['mim', 'nun', 'ha', 'waw', 'ya']],
];

const lessons = [];
let seen = [];
GROUPS.forEach(([slug, title, codes], i) => {
  lessons.push(letterLesson(i + 1, slug, title, codes, seen));
  seen = [...seen, ...codes];
});

// The checkpoint: every letter is fair game, weighted to the look-alikes.
const all = LETTERS.map((l) => l.code);
const checkpointSteps = [
  ...shuffle(['tha', 'kha', 'dhal', 'dad', 'ghayn', 'qaf']).map((c) => ({ ...findQuestion(byCode[c], all), key: `check-find-${c}` })),
  ...shuffle(['ha_heavy', 'ayn', 'sad', 'ha']).map((c) => ({ ...nameQuestion(byCode[c], all), key: `check-name-${c}` })),
  matchPairs('check-match', ['jim', 'ra', 'mim', 'ya']),
  arrange('check-order', ['alif', 'ba', 'ta', 'tha', 'jim']),
];
lessons.push({
  slug: 'alphabet-checkpoint',
  position: lessons.length + 1,
  title: 'Alphabet checkpoint',
  description: 'All 28 letters, with the ones that look alike',
  kind: 'CHECKPOINT',
  difficulty: 2,
  xpReward: 20,
  exercises: checkpointSteps.map((s, i) => ({ ...s, position: i + 1 })),
});

const UNITS = [
  ['arabic-alphabet', 'The Arabic alphabet', 'All 28 letters: their names, their shapes and their sounds.', 1],
  ['letter-shapes', 'Letter shapes and connections', 'How each letter changes shape at the start, middle and end of a word, and which letters never join.', 2],
  ['vowels', 'Arabic vowels', 'Fatḥa, kasra, ḍamma, sukūn, tanwīn, shadda and madd.', 2],
  ['reading-words', 'Reading Arabic words', 'Blending letters and vowels into syllables and words.', 2],
  ['quranic-reading', 'Quranic reading', 'Reading words, phrases and short verses in the Quranic script.', 2],
  ['tajweed', 'Tajweed fundamentals', 'An introduction to the rules of recitation, with audio, approved by qualified teachers.', 3],
  ['vocabulary', 'Quranic vocabulary', 'The most common words in the Quran and what they mean.', 3],
  ['surahs', 'Surah learning', 'Short surahs, verse by verse: reading, meaning and memorisation.', 3],
  ['fluency', 'Reading fluency', 'Longer passages, moving from audio support to reading on your own.', 3],
];

const ACHIEVEMENTS = [
  ['FIRST_LESSON', 'First lesson', 'You finished your first lesson. Every journey starts with a first step.', 'flag', 'LESSONS_COMPLETED', 1, null],
  ['ALPHABET_EXPLORER', 'Arabic alphabet explorer', 'You completed every lesson in the Arabic alphabet unit.', 'award', 'UNIT_COMPLETED', 1, 'arabic-alphabet'],
  ['PERFECT_LESSON', 'Careful learner', 'A lesson with no mistakes.', 'check-circle', 'PERFECT_LESSONS', 1, null],
  ['STREAK_3', 'Three days in a row', 'You learned on three days in a row.', 'zap', 'STREAK_DAYS', 3, null],
  ['STREAK_7', 'Seven-day streak', 'You learned every day for a week.', 'zap', 'STREAK_DAYS', 7, null],
  ['STREAK_30', 'Thirty-day streak', 'A month of learning, every single day.', 'sun', 'STREAK_DAYS', 30, null],
  ['XP_100', '100 XP', 'You have earned 100 XP.', 'star', 'TOTAL_XP', 100, null],
  ['XP_500', '500 XP', 'You have earned 500 XP.', 'star', 'TOTAL_XP', 500, null],
  ['PRACTICE_5', 'Steady reviser', 'You finished five practice sessions.', 'refresh-cw', 'PRACTICE_SESSIONS', 5, null],
  ['FIRST_SURAH', 'First surah completed', 'You studied every verse of your first surah.', 'book-open', 'SURAHS_COMPLETED', 1, null],
  ['WORDS_100', '100 Quranic words learned', 'You know 100 words from the Quran.', 'book', 'WORDS_LEARNED', 100, null],
  ['RECITATION_CHAMPION', 'Recitation practice champion', 'You practised your recitation 50 times.', 'mic', 'RECITATION_PRACTICES', 50, null],
].map(([code, title, description, icon, criteriaType, threshold, criteriaRef], i) => ({ code, title, description, icon, criteriaType, threshold, criteriaRef, position: i + 1 }));

const pack = {
  version: 1,
  sources: [
    {
      code: 'arabic-alphabet-standard',
      title: 'The standard Arabic alphabet (hijāʾī order), with plain-English sound guides for beginners',
      url: null,
      license: 'Original QuranLingo teaching content',
      notes: 'Letter names, order, forms and joining rules are standard. Sound descriptions are approximations, awaiting review by a qualified Quran teacher.',
    },
  ],
  course: {
    slug: 'quran-reading',
    title: 'Learn to read the Quran',
    description: 'From the first letter of the alphabet to reading and memorising short surahs.',
    position: 1,
  },
  units: UNITS.map(([slug, title, description, phase], i) => ({ slug, position: i + 1, title, description, phase })),
  letters: LETTERS.map(({ hint, ...l }) => ({ ...l, hint })),
  lessons: { 'arabic-alphabet': lessons.map((l) => ({ ...l, source: 'arabic-alphabet-standard' })) },
  achievements: ACHIEVEMENTS,
};

const out = new URL('../../backend/src/main/resources/content/course-quran-reading.json', import.meta.url);
writeFileSync(fileURLToPath(out), JSON.stringify(pack, null, 2) + '\n');
const count = lessons.reduce((n, l) => n + l.exercises.filter((e) => e.type !== 'TEACH').length, 0);
console.log(`Wrote ${lessons.length} lessons, ${count} exercises, ${LETTERS.length} letters.`);
