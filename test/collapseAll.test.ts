import test from 'node:test';
import assert from 'node:assert/strict';
import { TreeItemCollapsibleState, Uri } from 'vscode';
import { ByFlagTree } from '../src/tree/flagsByFlagTree';
import { ByEnvTree } from '../src/tree/flagsByEnvTree';
import { ProblemsTree } from '../src/tree/problemsTree';
import { FlagsService } from '../src/state/flagsService';
import { FlagDef, FlagFile, Usage } from '../src/model';

function flag(key: string, dev: boolean | undefined): FlagDef {
  const envStates = new Map();
  if (dev !== undefined) {
    envStates.set('dev', { env: 'dev', value: dev, range: undefined });
  }
  return { key, range: undefined as never, envStates };
}

function makeService(flags: readonly FlagDef[]) {
  const uri = new Uri('feature-flags.ts');
  const flagFile: FlagFile = {
    uri,
    constantName: 'featureFlags',
    constantFound: true,
    environments: ['dev'],
    flags,
  };
  const usages = new Map<string, readonly Usage[]>();
  let undefinedKeyUsages: readonly Usage[] = [];
  let unusedFlags: readonly FlagDef[] = [];
  const service = {
    flagFile,
    flagFileUri: uri,
    usages,
    get problems() {
      return { undefinedKeyUsages, unusedFlags };
    },
  } as unknown as FlagsService;
  return {
    service,
    setProblems(nextUndefined: readonly Usage[], nextUnused: readonly FlagDef[]) {
      undefinedKeyUsages = nextUndefined;
      unusedFlags = nextUnused;
    },
  };
}

test('collapseAll (By Flag): collapses groups and flags and changes item ids', () => {
  const { service } = makeService([
    flag('tienda-carro', true),
    flag('tienda-chat', false),
    flag('checkout', true),
  ]);
  const tree = new ByFlagTree(service);

  const rootsBefore = tree.getChildren();
  assert.equal(rootsBefore.length, 2);
  const groupBefore = tree.getTreeItem(rootsBefore[0]);
  const flatFlagBefore = tree.getTreeItem(rootsBefore[1]);
  assert.equal(groupBefore.collapsibleState, TreeItemCollapsibleState.Expanded);
  assert.equal(flatFlagBefore.collapsibleState, TreeItemCollapsibleState.Expanded);
  assert.ok(groupBefore.id);
  assert.ok(flatFlagBefore.id);

  tree.collapseAll();

  const rootsAfter = tree.getChildren();
  const groupAfter = tree.getTreeItem(rootsAfter[0]);
  const flatFlagAfter = tree.getTreeItem(rootsAfter[1]);
  assert.equal(groupAfter.collapsibleState, TreeItemCollapsibleState.Collapsed);
  assert.equal(flatFlagAfter.collapsibleState, TreeItemCollapsibleState.Collapsed);
  assert.notEqual(groupAfter.id, groupBefore.id);
  assert.notEqual(flatFlagAfter.id, flatFlagBefore.id);

  // Flags nested inside a group must also come back collapsed.
  const groupNode = rootsAfter[0];
  assert.equal(groupNode.kind, 'group');
  const nestedFlags = tree.getChildren(groupNode);
  assert.ok(nestedFlags.length > 0);
  for (const nested of nestedFlags) {
    assert.equal(tree.getTreeItem(nested).collapsibleState, TreeItemCollapsibleState.Collapsed);
  }
});

test('collapseAll (By Flag): expanding after collapse works, collapsing again bumps ids', () => {
  const { service } = makeService([flag('checkout', true)]);
  const tree = new ByFlagTree(service);

  tree.collapseAll();
  const collapsed = tree.getTreeItem(tree.getChildren()[0]);
  assert.equal(collapsed.collapsibleState, TreeItemCollapsibleState.Collapsed);

  tree.setFlagExpanded('checkout', true);
  const expanded = tree.getTreeItem(tree.getChildren()[0]);
  assert.equal(expanded.collapsibleState, TreeItemCollapsibleState.Expanded);
  assert.equal(expanded.id, collapsed.id);

  tree.collapseAll();
  const collapsedAgain = tree.getTreeItem(tree.getChildren()[0]);
  assert.equal(collapsedAgain.collapsibleState, TreeItemCollapsibleState.Collapsed);
  assert.notEqual(collapsedAgain.id, expanded.id);
});

test('collapseAll (By Environment): collapses env groups and prefix groups', () => {
  const { service } = makeService([
    flag('tienda-carro', true),
    flag('tienda-chat', false),
  ]);
  const tree = new ByEnvTree(service);

  const envNode = tree.getChildren()[0];
  const envBefore = tree.getTreeItem(envNode);
  const prefixNode = tree.getChildren(envNode)[0];
  const prefixBefore = tree.getTreeItem(prefixNode);
  assert.equal(envBefore.collapsibleState, TreeItemCollapsibleState.Expanded);
  assert.equal(prefixBefore.collapsibleState, TreeItemCollapsibleState.Expanded);
  assert.ok(envBefore.id);

  tree.collapseAll();

  const envAfter = tree.getTreeItem(tree.getChildren()[0]);
  const prefixAfter = tree.getTreeItem(tree.getChildren(envNode)[0]);
  assert.equal(envAfter.collapsibleState, TreeItemCollapsibleState.Collapsed);
  assert.equal(prefixAfter.collapsibleState, TreeItemCollapsibleState.Collapsed);
  assert.notEqual(envAfter.id, envBefore.id);
});

test('collapseAll (Problems): collapses both problem groups', () => {
  const unused = flag('checkout', true);
  const usage: Usage = {
    key: 'missing',
    uri: new Uri('app.ts'),
    range: undefined as never,
  };
  const { service, setProblems } = makeService([unused]);
  setProblems([usage], [unused]);
  const tree = new ProblemsTree(service);

  const rootsBefore = tree.getChildren();
  assert.equal(rootsBefore.length, 2);
  const before = rootsBefore.map(node => tree.getTreeItem(node));
  for (const item of before) {
    assert.equal(item.collapsibleState, TreeItemCollapsibleState.Expanded);
    assert.ok(item.id);
  }

  tree.collapseAll();

  const after = tree.getChildren().map(node => tree.getTreeItem(node));
  assert.equal(after.length, 2);
  for (let i = 0; i < after.length; i++) {
    assert.equal(after[i].collapsibleState, TreeItemCollapsibleState.Collapsed);
    assert.notEqual(after[i].id, before[i].id);
  }
});
