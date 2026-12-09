import test from 'node:test';
import assert from 'node:assert/strict';
import { parseFlagFile } from '../src/detector/flagFileParser';
import { Uri } from 'vscode';

const URI = new Uri('feature-flags.ts');

// Two flags: 'flag-a' defines dev/pre/pro, 'flag-b' lacks 'pro' (union must
// still detect pro from 'flag-a').
const BODY = `
  'flag-a': { dev: true,  pre: false, pro: true },
  'flag-b': { dev: false, pre: true },
`;

interface RangeLike {
  start: { line: number; character: number };
  end: { line: number; character: number };
}

function textAt(source: string, range: RangeLike): string {
  const line = source.split('\n')[range.start.line];
  return line.slice(range.start.character, range.end.character);
}

interface Fixture {
  readonly name: string;
  readonly source: string;
  readonly flagCount: number;
  readonly environments: readonly string[];
}

const fixtures: readonly Fixture[] = [
  {
    name: 'plain object literal (control)',
    source: `export const allowedFeatures = {${BODY}};`,
    flagCount: 2,
    environments: ['dev', 'pre', 'pro'],
  },
  {
    name: 'as SomeType',
    source: `type SomeFeatureMap = Record<string, Record<string, boolean>>;\nexport const allowedFeatures = {${BODY}} as SomeFeatureMap;`,
    flagCount: 2,
    environments: ['dev', 'pre', 'pro'],
  },
  {
    name: 'as const',
    source: `export const allowedFeatures = {${BODY}} as const;`,
    flagCount: 2,
    environments: ['dev', 'pre', 'pro'],
  },
  {
    name: 'satisfies Record<...>',
    source: `export const allowedFeatures = {${BODY}} satisfies Record<string, Record<string, boolean>>;`,
    flagCount: 2,
    environments: ['dev', 'pre', 'pro'],
  },
  {
    name: 'non-null (!)',
    source: `export const allowedFeatures = {${BODY}}!;`,
    flagCount: 2,
    environments: ['dev', 'pre', 'pro'],
  },
  {
    name: 'parenthesized',
    source: `export const allowedFeatures = ({${BODY}});`,
    flagCount: 2,
    environments: ['dev', 'pre', 'pro'],
  },
  {
    name: 'parenthesized + as (chained wrappers)',
    source: `export const allowedFeatures = (({${BODY}})) as const;`,
    flagCount: 2,
    environments: ['dev', 'pre', 'pro'],
  },
  {
    name: 'call expression — constant found, 0 flags (defensive-warning path)',
    source: `export const allowedFeatures = buildFlags();`,
    flagCount: 0,
    environments: [],
  },
];

for (const fixture of fixtures) {
  test(`parser: ${fixture.name}`, async () => {
    const parsed = await parseFlagFile(URI, fixture.source, 'allowedFeatures', []);

    assert.equal(parsed.constantFound, true, 'the const declaration must be found');
    assert.equal(parsed.flags.length, fixture.flagCount, 'flag count');
    assert.deepEqual([...parsed.environments], fixture.environments, 'auto-detected environments');

    if (fixture.flagCount === 0) {
      return;
    }

    const flagA = parsed.flags.find(f => f.key === 'flag-a');
    assert.ok(flagA, "'flag-a' parsed");
    assert.deepEqual(
      [...flagA.envStates].map(([env, state]) => [env, state.value]),
      [
        ['dev', true],
        ['pre', false],
        ['pro', true],
      ],
      "'flag-a' environment values",
    );

    // Ranges must point at the exact `true`/`false` tokens (surgical toggling).
    for (const state of flagA.envStates.values()) {
      assert.ok(state.range, `range present for env ${state.env}`);
      assert.equal(
        textAt(fixture.source, state.range!),
        String(state.value),
        `range of ${state.env} covers exactly the boolean token`,
      );
    }

    const flagB = parsed.flags.find(f => f.key === 'flag-b');
    assert.ok(flagB, "'flag-b' parsed");
    assert.equal(flagB.envStates.get('dev')?.value, false, "'flag-b' dev value");
    assert.equal(flagB.envStates.get('pro'), undefined, "'flag-b' does not define pro");
  });
}

test('parser: missing const → constantFound false', async () => {
  const parsed = await parseFlagFile(URI, 'export const somethingElse = {};', 'allowedFeatures', []);
  assert.equal(parsed.constantFound, false);
  assert.equal(parsed.flags.length, 0);
});

test('parser: environments setting override wins over auto-detection', async () => {
  const parsed = await parseFlagFile(URI, `export const allowedFeatures = {${BODY}};`, 'allowedFeatures', [
    'staging',
    'prod',
  ]);
  assert.deepEqual([...parsed.environments], ['staging', 'prod']);
});
