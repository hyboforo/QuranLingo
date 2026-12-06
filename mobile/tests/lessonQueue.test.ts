import { test } from 'node:test';
import assert from 'node:assert/strict';
import { advance, answer, currentStep, grade, HEARTS, upcomingClips, isFinished, isPair, isRightOrder, mistakesIn, outOfHearts, progressOf, rightAnswerText, startRun } from '../src/lib/lessonQueue';
import type { Exercise, Option } from '../src/lib/types';

const opt = (id: string, extra: Partial<Option> = {}): Option => ({ id, label: null, arabic: null, correct: false, matchKey: null, ...extra });
const teach: Exercise = { id: 't', type: 'TEACH', prompt: { title: 'Meet Alif' }, explanation: null, skills: [], options: [] };
const choice: Exercise = { id: 'c', type: 'MULTIPLE_CHOICE', prompt: {}, explanation: null, skills: [], options: [opt('a', { label: 'Alif', correct: true }), opt('b', { label: 'Bā' })] };
const order: Exercise = {
  id: 'o', type: 'ARRANGE', prompt: {}, explanation: null, skills: [],
  options: [opt('x', { arabic: 'ت', matchKey: '2' }), opt('y', { arabic: 'ا', matchKey: '0' }), opt('z', { arabic: 'ب', matchKey: '1' })],
};

test('teaching cards are not counted towards progress', () => {
  const run = startRun([teach, choice, order]);
  assert.equal(run.total, 2);
  assert.equal(progressOf(run), 0);
});

test('a right answer counts once and moves on', () => {
  let run = startRun([teach, choice]);
  run = advance(run);
  run = answer(run, choice, { optionId: 'a' }, true);
  assert.equal(progressOf(run), 1);
  run = advance(run);
  assert.ok(isFinished(run));
  assert.equal(mistakesIn(run), 0);
  assert.equal(run.hearts, HEARTS);
});

test('a wrong answer costs a heart and the exercise comes back at the end', () => {
  let run = startRun([choice, order]);
  run = advance(answer(run, choice, { optionId: 'b' }, false));
  assert.equal(run.hearts, HEARTS - 1);
  assert.equal(run.queue.length, 3);
  run = advance(answer(run, order, { order: ['y', 'z', 'x'] }, true));
  assert.equal(currentStep(run)?.id, 'c', 'the missed exercise is asked again');
  run = advance(answer(run, choice, { optionId: 'a' }, true));
  assert.ok(isFinished(run));
  assert.equal(mistakesIn(run), 1);
  assert.deepEqual(run.attempts.map((a) => a.exerciseId), ['c', 'o', 'c'], 'every answer is sent, wrong ones included');
});

test('five mistakes run out of hearts', () => {
  let run = startRun([choice]);
  for (let i = 0; i < HEARTS; i++) run = advance(answer(run, choice, { optionId: 'b' }, false));
  assert.ok(outOfHearts(run));
});

test('grading matches the server: choices, pairs, order', () => {
  assert.equal(grade(choice, { optionId: 'a' }), true);
  assert.equal(grade(choice, { optionId: 'b' }), false);
  assert.equal(grade(order, { order: ['y', 'z', 'x'] }), true);
  assert.equal(grade(order, { order: ['x', 'y', 'z'] }), false);
  assert.equal(isRightOrder(order.options, ['y', 'z']), false);
  assert.equal(grade(choice, { pairs: [['1', '2']], mistakes: 0 }), true);
  assert.equal(grade(choice, { pairs: [['1', '2']], mistakes: 1 }), false);
  assert.equal(isPair(opt('1', { matchKey: 'ba' }), opt('2', { matchKey: 'ba' })), true);
  assert.equal(isPair(opt('1', { matchKey: 'ba' }), opt('1', { matchKey: 'ba' })), false, 'a tile is not its own pair');
  assert.equal(isPair(opt('1', { matchKey: 'ba' }), opt('2', { matchKey: 'ta' })), false);
});

test('the right answer is written out after a wrong one', () => {
  assert.equal(rightAnswerText(choice), 'Alif');
  assert.equal(rightAnswerText(order), 'ا  ب  ت');
  assert.equal(rightAnswerText(teach), null);
});

test('judging yourself honestly costs no heart, but the exercise still comes back', () => {
  const repeat: Exercise = { id: 'r', type: 'LISTEN_REPEAT', prompt: {}, explanation: null, skills: [], options: [], audio: { code: 'letter:ba', url: '/media/audio/b.mp3', durationMs: 900, placeholder: true } };
  let run = startRun([repeat]);
  run = advance(answer(run, repeat, { knewIt: false }, false));
  assert.equal(run.hearts, HEARTS);
  assert.equal(currentStep(run)?.id, 'r');
  assert.equal(grade(repeat, { knewIt: true }), true);
});

test('the next clips are fetched ahead', () => {
  const clip = (id: string) => ({ code: id, url: `/media/audio/${id}.mp3`, durationMs: 1000, placeholder: false });
  const listen = (id: string): Exercise => ({ ...choice, id, type: 'LISTEN_SELECT', audio: clip(id) });
  const run = startRun([teach, listen('a'), choice, listen('b'), listen('c'), listen('d')]);
  assert.deepEqual(upcomingClips(run), ['/media/audio/a.mp3', '/media/audio/b.mp3']);
  assert.deepEqual(upcomingClips(advance(advance(run))), ['/media/audio/b.mp3', '/media/audio/c.mp3', '/media/audio/d.mp3']);
});
