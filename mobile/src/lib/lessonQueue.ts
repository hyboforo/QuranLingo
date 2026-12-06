import type { Answer, Attempt, Exercise, Option } from './types';

/**
 * The rules of a lesson, kept apart from the screens so they can be tested on their own.
 *
 * Every step is shown once, in order. An exercise answered wrongly costs a heart and comes back at the end of the
 * lesson, so the learner always finishes by getting it right: a mistake is something to practise, not a failure.
 * Running out of hearts ends the attempt gently, with a chance to try again.
 */
export const HEARTS = 5;

export type LessonRun = {
  queue: Exercise[];
  position: number;
  hearts: number;
  attempts: Attempt[];
  /** Exercises answered right at least once: what "progress" counts. */
  done: Set<string>;
  /** Exercises still to answer right, teaching cards excluded. */
  total: number;
};

export function startRun(exercises: Exercise[]): LessonRun {
  return { queue: [...exercises], position: 0, hearts: HEARTS, attempts: [], done: new Set(), total: exercises.filter((e) => e.type !== 'TEACH').length };
}

export const currentStep = (run: LessonRun): Exercise | undefined => run.queue[run.position];
export const isFinished = (run: LessonRun) => run.position >= run.queue.length;
export const outOfHearts = (run: LessonRun) => run.hearts <= 0;
export const progressOf = (run: LessonRun) => (run.total === 0 ? 1 : run.done.size / run.total);

/**
 * Records an answer to the current exercise; a wrong one comes back at the end of the queue. A wrong answer costs a
 * heart, except where the learner judged themselves ("I need more practice"): honesty mustn't be punished.
 */
export function answer(run: LessonRun, exercise: Exercise, given: Answer, correct: boolean): LessonRun {
  const attempts = [...run.attempts, { exerciseId: exercise.id, answer: given }];
  if (correct) return { ...run, attempts, done: new Set(run.done).add(exercise.id) };
  const cost = selfJudged(exercise) ? 0 : 1;
  return { ...run, attempts, hearts: run.hearts - cost, queue: [...run.queue, exercise] };
}

/** Exercises the learner marks themselves, because no app can fairly grade them. */
export const selfJudged = (exercise: Exercise) => exercise.type === 'LISTEN_REPEAT' || exercise.type === 'FLASHCARD';

/** The clips the next few steps will play, to fetch ahead of time. */
export const upcomingClips = (run: LessonRun, ahead = 3) =>
  run.queue.slice(run.position, run.position + ahead + 1).map((e) => e.audio?.url).filter((u): u is string => !!u);

export const advance = (run: LessonRun): LessonRun => ({ ...run, position: run.position + 1 });

export const mistakesIn = (run: LessonRun) => run.attempts.length - run.done.size;

// ── Grading: the same rules as the server's Grader, for instant feedback ───────────────────────────────────────

export const isRightChoice = (options: Option[], optionId: string) => options.some((o) => o.id === optionId && o.correct);

/** A tapped pair is right when both tiles share a match key and are different tiles. */
export const isPair = (a: Option, b: Option) => a.id !== b.id && a.matchKey != null && a.matchKey === b.matchKey;

/** An arrangement is right when each tile's match key is its place in the answer. */
export const isRightOrder = (options: Option[], order: string[]) =>
  order.length === options.length && order.every((id, i) => options.find((o) => o.id === id)?.matchKey === String(i));

/** The right answer, written out for the feedback after a wrong one. */
export function rightAnswerText(exercise: Exercise): string | null {
  if (exercise.type === 'MULTIPLE_CHOICE' || exercise.type === 'LISTEN_SELECT' || exercise.type === 'FILL_MISSING') {
    const right = exercise.options.find((o) => o.correct);
    return right ? (right.arabic ?? right.label) : null;
  }
  if (exercise.type === 'ARRANGE') {
    return [...exercise.options].sort((a, b) => Number(a.matchKey) - Number(b.matchKey)).map((o) => o.arabic ?? o.label).join('  ');
  }
  return null;
}

/** A completion id made once per finished lesson, so retrying the upload (or an offline queue) never counts twice. */
export const newCompletionId = () => `c-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;

/** Grades an answer on the phone, for instant feedback. The server grades it again before anything is awarded. */
export function grade(exercise: Exercise, given: Answer): boolean {
  if ('optionId' in given) return isRightChoice(exercise.options, given.optionId);
  if ('pairs' in given) return given.mistakes === 0;
  if ('order' in given) return isRightOrder(exercise.options, given.order);
  return given.knewIt;
}
