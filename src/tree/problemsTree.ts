import * as vscode from 'vscode';
import { FlagDef, Usage } from '../model';
import { FlagsService } from '../state/flagsService';
import { matchesFlagQuery, normalizeFilterQuery } from './filter';

export type ProblemsNode =
  | { readonly kind: 'group'; readonly group: 'undefined' | 'unused' }
  | { readonly kind: 'undefinedUsage'; readonly usage: Usage }
  | { readonly kind: 'unusedFlag'; readonly key: string }
  | { readonly kind: 'empty' };

/**
 * "Problems" view: used-but-undefined keys (typos) and defined-but-unused
 * flags (cleanup candidates). Empty tree → welcome content.
 */
export class ProblemsTree implements vscode.TreeDataProvider<ProblemsNode> {
  private readonly _onDidChangeTreeData = new vscode.EventEmitter<ProblemsNode | undefined>();
  readonly onDidChangeTreeData = this._onDidChangeTreeData.event;
  private _query = '';
  private _generation = 0;
  private readonly collapsedGroups = new Set<'undefined' | 'unused'>();

  constructor(private readonly _service: FlagsService) {}

  get filterQuery(): string {
    return this._query;
  }

  get hasFilter(): boolean {
    return this._query !== '';
  }

  setFilter(query: string): void {
    this._query = normalizeFilterQuery(query);
    this.fire();
  }

  setGroupExpanded(group: 'undefined' | 'unused', expanded: boolean): void {
    if (expanded) {
      this.collapsedGroups.delete(group);
    } else {
      this.collapsedGroups.add(group);
    }
  }

  collapseAll(): void {
    const problems = this._service.problems;
    if (problems.undefinedKeyUsages.length > 0) {
      this.collapsedGroups.add('undefined');
    }
    if (problems.unusedFlags.length > 0) {
      this.collapsedGroups.add('unused');
    }
    // VS Code keeps the UI collapse state per tree item id; bumping the
    // generation changes root ids so items are recreated as Collapsed.
    this._generation++;
    this.fire();
  }

  fire(): void {
    this._onDidChangeTreeData.fire(undefined);
  }

  private filteredUndefined(): Usage[] {
    return this._service.problems.undefinedKeyUsages.filter(u =>
      matchesFlagQuery(u.key, this._query),
    );
  }

  private filteredUnused(): readonly FlagDef[] {
    return this._service.problems.unusedFlags.filter(f => matchesFlagQuery(f.key, this._query));
  }

  getChildren(node?: ProblemsNode): ProblemsNode[] {
    const problems = this._service.problems;
    const undefinedUsages = this.filteredUndefined();
    const unusedFlags = this.filteredUnused();
    if (node === undefined) {
      const hasAnyProblem =
        problems.undefinedKeyUsages.length > 0 || problems.unusedFlags.length > 0;
      if (hasAnyProblem && this.hasFilter && undefinedUsages.length === 0 && unusedFlags.length === 0) {
        return [{ kind: 'empty' }];
      }
      const groups: ProblemsNode[] = [];
      if (undefinedUsages.length > 0) {
        groups.push({ kind: 'group', group: 'undefined' });
      }
      if (unusedFlags.length > 0) {
        groups.push({ kind: 'group', group: 'unused' });
      }
      return groups;
    }
    if (node.kind === 'group' && node.group === 'undefined') {
      return undefinedUsages.map(usage => ({ kind: 'undefinedUsage', usage }));
    }
    if (node.kind === 'group' && node.group === 'unused') {
      return unusedFlags.map(f => ({ kind: 'unusedFlag', key: f.key }));
    }
    return [];
  }

  getTreeItem(node: ProblemsNode): vscode.TreeItem {
    if (node.kind === 'empty') {
      const item = new vscode.TreeItem(
        `No problems match "${this._query}"`,
        vscode.TreeItemCollapsibleState.None,
      );
      item.iconPath = new vscode.ThemeIcon('search');
      item.contextValue = 'flagMatrix.emptyNode';
      item.command = {
        command: 'flagMatrix.clearProblemsSearch',
        title: 'Clear filter',
      };
      item.tooltip = 'Click to clear the filter.';
      return item;
    }

    if (node.kind === 'group') {
      const isUndefined = node.group === 'undefined';
      const count = isUndefined
        ? this.filteredUndefined().length
        : this.filteredUnused().length;
      const state = this.collapsedGroups.has(node.group)
        ? vscode.TreeItemCollapsibleState.Collapsed
        : vscode.TreeItemCollapsibleState.Expanded;
      const item = new vscode.TreeItem(
        isUndefined ? 'Used but not defined' : 'Defined but never used',
        state,
      );
      item.id = `flagMatrix.problems.group:${this._generation}:${node.group}`;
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
