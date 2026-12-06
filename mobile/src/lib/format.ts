/** Small wording helpers, kept pure so they can be tested. */

export const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

export const percent = (fraction: number) => `${Math.round(Math.max(0, Math.min(1, fraction)) * 100)}%`;

export function greeting(partOfDay: 'morning' | 'afternoon' | 'evening', name: string) {
  const first = name.trim().split(/\s+/)[0] || 'friend';
  return `Good ${partOfDay}, ${first}`;
}

const reasons: Record<string, string> = {
  LESSON: 'Lesson complete',
  LESSON_REPEAT: 'Lesson practised again',
  PRACTICE: 'Practice session',
  PERFECT_BONUS: 'No mistakes',
  DAILY_CHALLENGE: "Today's challenge",
};
export const xpReason = (reason: string) => reasons[reason] ?? reason.replace(/_/g, ' ').toLowerCase();

/** "Mon".."Sun" for a yyyy-mm-dd day, read as a calendar date (no time zone shift). */
export function weekday(day: string) {
  const [y, m, d] = day.split('-').map(Number);
  return ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'][new Date(Date.UTC(y, m - 1, d)).getUTCDay()];
}

/** A short, kind line for the end of a lesson, by how it went. */
export function encouragement(accuracy: number) {
  if (accuracy >= 1) return 'Perfect! Not a single slip.';
  if (accuracy >= 0.8) return 'Excellent work. Keep going!';
  if (accuracy >= 0.5) return 'Good effort. Each mistake was a chance to learn.';
  return 'You finished, and that is what counts. Practice will make it easier.';
}

export const validEmail = (email: string) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim());
export const passwordProblem = (password: string) => (password.length < 8 ? 'Use at least 8 characters.' : null);
