import test from 'node:test';
import assert from 'node:assert/strict';
import { matchesFlagQuery, normalizeFilterQuery } from '../src/tree/filter';

test('filter: empty and whitespace queries match everything', () => {
  assert.equal(matchesFlagQuery('dark mode', ''), true);
  assert.equal(matchesFlagQuery('dark mode', '   '), true);
});

test('filter: full name matches case-insensitively', () => {
  assert.equal(matchesFlagQuery('dark mode', 'dark mode'), true);
  assert.equal(matchesFlagQuery('dark mode', 'DARK MODE'), true);
});

test('filter: partial match anywhere in the name', () => {
  assert.equal(matchesFlagQuery('new search filters', 'search'), true);
  assert.equal(matchesFlagQuery('new search filters', 'Filt'), true);
  assert.equal(matchesFlagQuery('new search filters', 'ters'), true);
});

test('filter: non-matching query returns false', () => {
  assert.equal(matchesFlagQuery('dark mode', 'checkout'), false);
  assert.equal(matchesFlagQuery('dark mode', 'mode dark'), false);
});

test('filter: query is trimmed', () => {
  assert.equal(normalizeFilterQuery('  new  '), 'new');
  assert.equal(matchesFlagQuery('new search filters', '  search  '), true);
});
