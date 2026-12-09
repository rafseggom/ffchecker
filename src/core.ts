import * as vscode from 'vscode';
import { Usage } from './model';
import { FlagsService } from './state/flagsService';
import { ByFlagTree } from './tree/flagsByFlagTree';
import { ByEnvTree } from './tree/flagsByEnvTree';
import { ProblemsTree } from './tree/problemsTree';

function nodeKey(arg: unknown): string | undefined {
  if (typeof arg === 'string') {
    return arg;
  }
  if (typeof arg === 'object' && arg !== null) {
    const candidate = (arg as { key?: unknown }).key;
    if (typeof candidate === 'string') {
      return candidate;
    }
  }
  return undefined;
}

function isUsage(arg: unknown): arg is Usage {
  if (typeof arg !== 'object' || arg === null) {
    return false;
  }
  const candidate = arg as Partial<Usage>;
  return (
    typeof candidate.key === 'string' &&
    candidate.uri instanceof vscode.Uri &&
    candidate.range instanceof vscode.Range
  );
}

/**
 * Full activation: a flag file exists, so trees, commands, checkboxes,
 * diagnostics and watchers are wired up. Only called once per session.
 */
export function activateCore(context: vscode.ExtensionContext, flagFileUri: vscode.Uri): void {
  const service = new FlagsService(flagFileUri);
  service.start();
  context.subscriptions.push(service);

  const byFlag = new ByFlagTree(service);
  const byEnv = new ByEnvTree(service);
  const problems = new ProblemsTree(service);
  service.onDidChange(() => {
    byFlag.fire();
    byEnv.fire();
    problems.fire();
  });

  const byFlagView = vscode.window.createTreeView('flagMatrix.byFlag', { treeDataProvider: byFlag });
  const byEnvView = vscode.window.createTreeView('flagMatrix.byEnv', { treeDataProvider: byEnv });
  const problemsView = vscode.window.createTreeView('flagMatrix.problems', { treeDataProvider: problems });
  context.subscriptions.push(byFlagView, byEnvView, problemsView);

  // Native tree checkboxes: one per flag × environment slot.
  context.subscriptions.push(
    byFlagView.onDidChangeCheckboxState(event => {
      for (const [node, state] of event.items) {
        if (node.kind === 'env') {
          void service.setEnv(node.key, node.env, state === vscode.TreeItemCheckboxState.Checked);
        }
      }
    }),
    byEnvView.onDidChangeCheckboxState(event => {
      for (const [node, state] of event.items) {
        if (node.kind === 'flagInEnv') {
          void service.setEnv(node.key, node.env, state === vscode.TreeItemCheckboxState.Checked);
        }
      }
    }),
  );

  const register = (id: string, handler: (...args: never[]) => unknown): void => {
    context.subscriptions.push(vscode.commands.registerCommand(id, handler));
  };

  register('flagMatrix.refresh', () => {
    void service.refresh();
  });

  register('flagMatrix.openFlagFile', async () => {
    const doc = await vscode.workspace.openTextDocument(flagFileUri);
    await vscode.window.showTextDocument(doc);
  });

  register('flagMatrix.goToDefinition', (key?: unknown) => {
    const k = nodeKey(key);
    if (k !== undefined) {
      void service.revealFlag(k);
    }
  });

  register('flagMatrix.goToUsage', (usage?: unknown) => {
    if (isUsage(usage)) {
      void service.revealUsage(usage);
    }
  });

  register('flagMatrix.copyKey', (arg?: unknown) => {
    const k = nodeKey(arg);
    if (k !== undefined) {
      void vscode.env.clipboard.writeText(k);
    }
  });

  register('flagMatrix.toggleEnv', (key?: unknown, env?: unknown) => {
    if (typeof key === 'string' && typeof env === 'string') {
      void service.toggleEnv(key, env);
    }
  });

  register('flagMatrix.enableAllEnvironments', (arg?: unknown) => {
    const k = nodeKey(arg);
    if (k !== undefined) {
      void service.setAllEnvironments(k, true);
    }
  });

  register('flagMatrix.disableAllEnvironments', (arg?: unknown) => {
    const k = nodeKey(arg);
    if (k !== undefined) {
      void service.setAllEnvironments(k, false);
    }
  });
}
