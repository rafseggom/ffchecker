import * as vscode from 'vscode';
import { Usage } from '../model';
import { FlagsService } from '../state/flagsService';

export type ProblemsNode =
  | { readonly kind: 'group'; readonly group: 'undefined' | 'unused' }
  | { readonly kind: 'undefinedUsage'; readonly usage: Usage }
  | { readonly kind: 'unusedFlag'; readonly key: string };

/**
 * "Problems" view: used-but-undefined keys (typos) and defined-but-unused
 * flags (cleanup candidates). Empty tree → welcome content.
 */
export class ProblemsTree implements vscode.TreeDataProvider<ProblemsNode> {
  private readonly _onDidChangeTreeData = new vscode.EventEmitter<ProblemsNode | undefined>();
  readonly onDidChangeTreeData = this._onDidChangeTreeData.event;

  constructor(private readonly _service: FlagsService) {}

  fire(): void {
    this._onDidChangeTreeData.fire(undefined);
  }

  getChildren(node?: ProblemsNode): ProblemsNode[] {
    const problems = this._service.problems;
    if (node === undefined) {
      const groups: ProblemsNode[] = [];
      if (problems.undefinedKeyUsages.length > 0) {
        groups.push({ kind: 'group', group: 'undefined' });
      }
      if (problems.unusedFlags.length > 0) {
        groups.push({ kind: 'group', group: 'unused' });
      }
      return groups;
    }
    if (node.kind === 'group' && node.group === 'undefined') {
      return problems.undefinedKeyUsages.map(usage => ({ kind: 'undefinedUsage', usage }));
    }
    if (node.kind === 'group' && node.group === 'unused') {
      return problems.unusedFlags.map(f => ({ kind: 'unusedFlag', key: f.key }));
    }
    return [];
  }

  getTreeItem(node: ProblemsNode): vscode.TreeItem {
    if (node.kind === 'group') {
      const isUndefined = node.group === 'undefined';
      const count = isUndefined
        ? this._service.problems.undefinedKeyUsages.length
        : this._service.problems.unusedFlags.length;
      const item = new vscode.TreeItem(
        isUndefined ? 'Used but not defined' : 'Defined but never used',
        vscode.TreeItemCollapsibleState.Expanded,
      );
      item.iconPath = new vscode.ThemeIcon(isUndefined ? 'warning' : 'info');
      item.description = `(${count})`;
      item.contextValue = 'flagMatrix.problemGroupNode';
      item.tooltip = isUndefined
        ? 'Flag keys referenced via helper calls or direct access that do not exist in the flag file (likely typos).'
        : 'Flags defined in the flag file with no usages found in the workspace.';
      return item;
    }

    if (node.kind === 'undefinedUsage') {
      const item = new vscode.TreeItem(node.usage.key, vscode.TreeItemCollapsibleState.None);
      item.iconPath = new vscode.ThemeIcon('error');
      item.description = `${vscode.workspace.asRelativePath(node.usage.uri)}:${node.usage.range.start.line + 1}`;
      item.contextValue = 'flagMatrix.problemUsageNode';
      item.command = { command: 'flagMatrix.goToUsage', title: 'Open', arguments: [node.usage] };
      item.tooltip = `'${node.usage.key}' is not defined in the flag file. Open to review.`;
      return item;
    }

    const item = new vscode.TreeItem(node.key, vscode.TreeItemCollapsibleState.None);
    item.iconPath = new vscode.ThemeIcon('circle-outline');
    item.contextValue = 'flagMatrix.problemFlagNode';
    item.command = { command: 'flagMatrix.goToDefinition', title: 'Go to Definition', arguments: [node.key] };
    item.tooltip = `'${node.key}' has no usages in the workspace.`;
    return item;
  }
}
