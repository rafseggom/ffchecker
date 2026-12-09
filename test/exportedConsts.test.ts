import test from 'node:test';
import assert from 'node:assert/strict';
import { findExportedConstCandidates } from '../src/detector/exportedConsts';

const FLAG_BODY = `
  'checkout v2': { dev: true,  pre: false, pro: false },
  'beta badge':  { dev: false, pre: true },
`;

test('candidates: ranks flag-like consts first, skips non-exported and non-literals', async () => {
  const text = `
const notExported = { 'x': { dev: true } };
export const theme = { color: 'blue', font: 'Inter' };
export const MY_FLAGS = {${FLAG_BODY}};
export const helper = buildFlags();
`;
  const candidates = await findExportedConstCandidates(text);

  assert.deepEqual(
    candidates.map(c => c.name),
    ['MY_FLAGS', 'theme'],
  );
  assert.equal(candidates[0].flagEntryCount, 2, 'both entries look like flags');
  assert.equal(candidates[1].flagEntryCount, 0, 'no boolean-bearing entries');
});

test('candidates: unwraps as/satisfies/parens around the object literal', async () => {
  const text = `
export const wrapped = ({${FLAG_BODY}}) as const;
export const typed: Record<string, Record<string, boolean>> = {${FLAG_BODY}} satisfies Record<string, Record<string, boolean>>;
`;
  const candidates = await findExportedConstCandidates(text);

  assert.deepEqual(
    candidates.map(c => c.name),
    ['typed', 'wrapped'],
  );
  assert.equal(candidates[0].flagEntryCount, 2);
  assert.equal(candidates[1].flagEntryCount, 2);
});

test('candidates: object with non-object entries still counts as 0, flat booleans too', async () => {
  const text = `
export const flat = { 'a': true, 'b': false };
export const nested = { 'a': { enabled: 'yes' } };
`;
  const candidates = await findExportedConstCandidates(text);

  assert.deepEqual(
    candidates.map(c => c.flagEntryCount),
    [0, 0],
  );
});

test('candidates: no exported const objects → empty result', async () => {
  const text = `
export function isFeatureEnabled(flag: string): boolean { return true; }
export const limit = 100;
`;
  const candidates = await findExportedConstCandidates(text);

  assert.deepEqual(candidates, []);
});

test('candidates: export declare is ignored', async () => {
  const text = `export declare const ambient: Record<string, Record<string, boolean>>;`;
  const candidates = await findExportedConstCandidates(text);

  assert.deepEqual(candidates, []);
});
