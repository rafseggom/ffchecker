import test from 'node:test';
import assert from 'node:assert/strict';
import { flagLeafLabel, groupFlagsByPrefix, splitFlagKey } from '../src/tree/grouping';

const flag = (key: string) => ({ key });

test('grouping: splitFlagKey splits on the first separator', () => {
  assert.deepEqual(splitFlagKey('tienda-carro-pago', '-'), {
    prefix: 'tienda',
    rest: 'carro-pago',
  });
  assert.equal(splitFlagKey('sin-separador-aqui', ''), undefined);
  assert.equal(splitFlagKey('-inicio', '-'), undefined);
  assert.equal(splitFlagKey('final-', '-'), undefined);
});

test('grouping: prefixes shared by 2+ flags become groups in first-seen order', () => {
  const flags = [
    flag('tienda-carro'),
    flag('checkout'),
    flag('tienda-chat'),
    flag('tienda-escaparate'),
    flag('admin-usuarios'),
    flag('admin-roles'),
  ];
  const entries = groupFlagsByPrefix(flags, '-');
  assert.deepEqual(
    entries.map(entry =>
      entry.kind === 'group'
        ? { group: entry.prefix, keys: entry.flags.map(f => f.key) }
        : { flag: entry.flag.key },
    ),
    [
      { group: 'tienda', keys: ['tienda-carro', 'tienda-chat', 'tienda-escaparate'] },
      { flag: 'checkout' },
      { group: 'admin', keys: ['admin-usuarios', 'admin-roles'] },
    ],
  );
});

test('grouping: a lone prefixed flag stays flat', () => {
  const entries = groupFlagsByPrefix([flag('tienda-carro'), flag('otra-cosa')], '-');
  assert.deepEqual(entries.map(e => e.kind), ['flag', 'flag']);
});

test('grouping: empty separator disables grouping', () => {
  const entries = groupFlagsByPrefix([flag('tienda-carro'), flag('tienda-chat')], '');
  assert.deepEqual(entries.map(e => e.kind), ['flag', 'flag']);
});

test('grouping: custom multi-char separator works', () => {
  const entries = groupFlagsByPrefix([flag('app::uno'), flag('app::dos')], '::');
  assert.equal(entries.length, 1);
  assert.equal(entries[0].kind, 'group');
  if (entries[0].kind === 'group') {
    assert.equal(entries[0].prefix, 'app');
  }
});

test('grouping: leaf label removes the prefix only when grouped', () => {
  assert.equal(flagLeafLabel('tienda-carro', 'tienda', '-'), 'carro');
  assert.equal(flagLeafLabel('tienda-carro', undefined, '-'), 'tienda-carro');
  assert.equal(flagLeafLabel('otra-cosa', 'tienda', '-'), 'otra-cosa');
});
