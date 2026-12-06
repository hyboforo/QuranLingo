import { test } from 'node:test';
import assert from 'node:assert/strict';
import { greeting, passwordProblem, percent, plural, validEmail, weekday, xpReason } from '../src/lib/format';

test('wording helpers', () => {
  assert.equal(plural(1, 'day'), '1 day');
  assert.equal(plural(3, 'day'), '3 days');
  assert.equal(percent(0.875), '88%');
  assert.equal(percent(1.4), '100%');
  assert.equal(greeting('morning', '  Amina Yusuf '), 'Good morning, Amina');
  assert.equal(xpReason('PERFECT_BONUS'), 'No mistakes');
  assert.equal(weekday('2026-12-06'), 'Sun');
});

test('sign-up checks', () => {
  assert.ok(validEmail(' a@b.co '));
  assert.ok(!validEmail('a@b'));
  assert.equal(passwordProblem('short'), 'Use at least 8 characters.');
  assert.equal(passwordProblem('long enough'), null);
});
