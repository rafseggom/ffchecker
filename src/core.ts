import * as vscode from 'vscode';
import { Usage } from './model';
import { FlagsService } from './state/flagsService';
import { ByFlagTree } from './tree/flagsByFlagTree';
import { ByEnvTree } from './tree/flagsByEnvTree';
import { ProblemsTree } from './tree/problemsTree';
import { matchesFlagQuery } from './tree/filter';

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
 * Small live-search box for a tree view: typing filters the tree immediately,
 * Enter keeps the filter and Esc restores the previous one.
 */
function promptFilter(
  title: string,
  current: string,
  onLiveChange: (value: string) => void,
): Promise<string | undefined> {
  const input = vscode.window.createInputBox();
  input.title = title;
  input.placeholder = 'Type part of a flag name (case-insensitive)';
  input.prompt = 'Enter to keep the filter · Esc to cancel · empty to clear';
  input.value = current;
  let accepted = false;
  return new Promise<string | undefined>(resolve => {
    const subscriptions: vscode.Disposable[] = [
      input.onDidChangeValue(value => onLiveChange(value)),
      input.onDidAccept(() => {
        accepted = true;
        input.hide();
      }),
      input.onDidHide(() => {
        onLiveChange(accepted ? input.value : current);
        for (const subscription of subscriptions) {
          subscription.dispose();
        }
        input.dispose();
        resolve(accepted ? input.value.trim() : undefined);
      }),
    ];
    input.show();
  });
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

  const byFlagView = vscode.window.createTreeView('flagMatrix.byFlag', { treeDataProvider: byFlag });
  const byEnvView = vscode.window.createTreeView('flagMatrix.byEnv', { treeDataProvider: byEnv });
  const problemsView = vscode.window.createTreeView('flagMatrix.problems', { treeDataProvider: problems });
  context.subscriptions.push(byFlagView, byEnvView, problemsView);

  const updateFilterUi = (): void => {
    const allFlags = service.flagFile?.flags ?? [];
    const flagMatches = allFlags.filter(f => matchesFlagQuery(f.key, byFlag.filterQuery)).length;
    const envMatches = allFlags.filter(f => matchesFlagQuery(f.key, byEnv.filterQuery)).length;
    const undefinedMatches = service.problems.undefinedKeyUsages.filter(u =>
      matchesFlagQuery(u.key, problems.filterQuery),
    ).length;
    const unusedMatches = service.problems.unusedFlags.filter(f =>
      matchesFlagQuery(f.key, problems.filterQuery),
    ).length;
    const totalProblems =
      service.problems.undefinedKeyUsages.length + service.problems.unusedFlags.length;

    byFlagView.message = byFlag.hasFilter
      ? `Filter: "${byFlag.filterQuery}" · ${flagMatches} of ${allFlags.length} flags`
      : undefined;
    byEnvView.message = byEnv.hasFilter
      ? `Filter: "${byEnv.filterQuery}" · ${envMatches} of ${allFlags.length} flags`
      : undefined;
    problemsView.message = problems.hasFilter
      ? `Filter: "${problems.filterQuery}" · ${undefinedMatches + unusedMatches} of ${totalProblems} problems`
      : undefined;
    void vscode.commands.executeCommand(
      'setContext',
      'flagMatrixByFlagFilterActive',
      byFlag.hasFilter,
    );
    void vscode.commands.executeCommand(
      'setContext',
      'flagMatrixByEnvFilterActive',
      byEnv.hasFilter,
    );
    void vscode.commands.executeCommand(
      'setContext',
      'flagMatrixProblemsFilterActive',
      problems.hasFilter,
    );
  };

  service.onDidChange(() => {
    byFlag.fire();
    byEnv.fire();
    problems.fire();
    updateFilterUi();
  });
  updateFilterUi();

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
    byFlagView.onDidExpandElement(event => {
      if (event.element.kind === 'group') {
        byFlag.setGroupExpanded(event.element.prefix, true);
      } else if (event.element.kind === 'flag') {
        byFlag.setFlagExpanded(event.element.key, true);
      }
    }),
    byFlagView.onDidCollapseElement(event => {
      if (event.element.kind === 'group') {
        byFlag.setGroupExpanded(event.element.prefix, false);
      } else if (event.element.kind === 'flag') {
        byFlag.setFlagExpanded(event.element.key, false);
      }
    }),
    byEnvView.onDidExpandElement(event => {
      if (event.element.kind === 'envGroup') {
        byEnv.setEnvExpanded(event.element.env, true);
      } else if (event.element.kind === 'prefixGroup') {
        byEnv.setPrefixExpanded(event.element.env, event.element.prefix, true);
      }
    }),
    byEnvView.onDidCollapseElement(event => {
      if (event.element.kind === 'envGroup') {
        byEnv.setEnvExpanded(event.element.env, false);
      } else if (event.element.kind === 'prefixGroup') {
        byEnv.setPrefixExpanded(event.element.env, event.element.prefix, false);
      }
    }),
    problemsView.onDidExpandElement(event => {
      if (event.element.kind === 'group') {
        problems.setGroupExpanded(event.element.group, true);
      }
    }),
    problemsView.onDidCollapseElement(event => {
      if (event.element.kind === 'group') {
        problems.setGroupExpanded(event.element.group, false);
      }
    }),
  );

  const register = (id: string, handler: (...args: never[]) => unknown): void => {
    context.subscriptions.push(vscode.commands.registerCommand(id, handler));
  };

  register('flagMatrix.refresh', () => {
    void service.refresh();
  });

  register('flagMatrix.collapseByFlag', () => {
    byFlag.collapseAll();
  });

  register('flagMatrix.collapseByEnv', () => {
    byEnv.collapseAll();
  });

  register('flagMatrix.collapseProblems', () => {
    problems.collapseAll();
  });

  register('flagMatrix.searchByFlag', () => {
    void promptFilter('By Flag: search flags', byFlag.filterQuery, value => {
      byFlag.setFilter(value);
      updateFilterUi();
    });
  });

  register('flagMatrix.clearByFlagSearch', () => {
    byFlag.setFilter('');
    updateFilterUi();
  });

  register('flagMatrix.searchByEnv', () => {
    void promptFilter('By Environment: search flags', byEnv.filterQuery, value => {
      byEnv.setFilter(value);
      updateFilterUi();
    });
  });

  register('flagMatrix.clearByEnvSearch', () => {
    byEnv.setFilter('');
    updateFilterUi();
  });

  register('flagMatrix.searchProblems', () => {
    void promptFilter('Problems: search flags', problems.filterQuery, value => {
      problems.setFilter(value);
      updateFilterUi();
    });
  });

  register('flagMatrix.clearProblemsSearch', () => {
    problems.setFilter('');
    updateFilterUi();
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
