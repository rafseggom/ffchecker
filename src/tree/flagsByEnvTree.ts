import * as vscode from 'vscode';
import { readConfig } from '../config';
import { countEnabled, FlagDef } from '../model';
import { FlagsService } from '../state/flagsService';
import { matchesFlagQuery, normalizeFilterQuery } from './filter';
import { stateMark } from './format';
import { FlagTreeEntry, flagLeafLabel, groupFlagsByPrefix } from './grouping';

export type ByEnvNode =
  | { readonly kind: 'envGroup'; readonly env: string }
  | { readonly kind: 'prefixGroup'; readonly env: string; readonly prefix: string }
  | { readonly kind: 'flagInEnv'; readonly env: string; readonly key: string; readonly groupPrefix?: string }
  | { readonly kind: 'empty' };

/** "By Environment" view: what is enabled in each environment, at a glance. */
export class ByEnvTree implements vscode.TreeDataProvider<ByEnvNode> {
  private readonly _onDidChangeTreeData = new vscode.EventEmitter<ByEnvNode | undefined>();
  readonly onDidChangeTreeData = this._onDidChangeTreeData.event;
  private _query = '';
  private _generation = 0;
  private readonly collapsedEnvs = new Set<string>();
  private readonly collapsedPrefixes = new Set<string>();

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

  setEnvExpanded(env: string, expanded: boolean): void {
    if (expanded) {
      this.collapsedEnvs.delete(env);
    } else {
      this.collapsedEnvs.add(env);
    }
  }

  setPrefixExpanded(env: string, prefix: string, expanded: boolean): void {
    const key = this.prefixKey(env, prefix);
    if (expanded) {
      this.collapsedPrefixes.delete(key);
    } else {
      this.collapsedPrefixes.add(key);
    }
  }

  collapseAll(): void {
    const file = this._service.flagFile;
    if (!file) {
      return;
    }
    const entries = this.entries();
    for (const env of file.environments) {
      this.collapsedEnvs.add(env);
      for (const entry of entries) {
        if (entry.kind === 'group') {
          this.collapsedPrefixes.add(this.prefixKey(env, entry.prefix));
        }
      }
    }
    // VS Code keeps the UI collapse state per tree item id; bumping the
    // generation changes root ids so items are recreated as Collapsed.
    this._generation++;
    this.fire();
  }

  fire(): void {
    this._onDidChangeTreeData.fire(undefined);
  }

  private prefixKey(env: string, prefix: string): string {
    return `${env}\u0000${prefix}`;
  }

  private separator(): string {
    return readConfig(this._service.flagFileUri).groupSeparator;
  }

  private entries(): FlagTreeEntry<FlagDef>[] {
    const file = this._service.flagFile;
    if (!file) {
      return [];
    }
    return groupFlagsByPrefix(file.flags, this.separator());
  }

  private findGroup(prefix: string): readonly FlagDef[] {
    const entry = this.entries().find(e => e.kind === 'group' && e.prefix === prefix);
    return entry !== undefined && entry.kind === 'group' ? entry.flags : [];
  }

  private entryHasMatch(entry: FlagTreeEntry<FlagDef>): boolean {
    if (entry.kind === 'group') {
      return entry.flags.some(f => matchesFlagQuery(f.key, this._query));
    }
    return matchesFlagQuery(entry.flag.key, this._query);
  }

  getChildren(node?: ByEnvNode): ByEnvNode[] {
    const file = this._service.flagFile;
    if (!file) {
      return [];
    }
    if (node === undefined) {
      if (this.hasFilter && !this.entries().some(entry => this.entryHasMatch(entry))) {
        return [{ kind: 'empty' }];
      }
      return file.environments.map(env => ({ kind: 'envGroup', env }));
    }
    if (node.kind === 'envGroup') {
      const nodes: ByEnvNode[] = [];
      for (const entry of this.entries()) {
        if (entry.kind === 'group') {
          if (entry.flags.some(f => matchesFlagQuery(f.key, this._query))) {
            nodes.push({ kind: 'prefixGroup', env: node.env, prefix: entry.prefix });
          }
        } else if (matchesFlagQuery(entry.flag.key, this._query)) {
          nodes.push({ kind: 'flagInEnv', env: node.env, key: entry.flag.key });
        }
      }
      return nodes;
    }
    if (node.kind === 'prefixGroup') {
      return this.findGroup(node.prefix)
        .filter(f => matchesFlagQuery(f.key, this._query))
        .map(f => ({
          kind: 'flagInEnv',
          env: node.env,
          key: f.key,
          groupPrefix: node.prefix,
        }));
    }
    return [];
  }

  getTreeItem(node: ByEnvNode): vscode.TreeItem {
    const file = this._service.flagFile;
    if (!file) {
      return new vscode.TreeItem('');
    }

    if (node.kind === 'empty') {
      const item = new vscode.TreeItem(
        `No flags match "${this._query}"`,
        vscode.TreeItemCollapsibleState.None,
      );
      item.iconPath = new vscode.ThemeIcon('search');
      item.contextValue = 'flagMatrix.emptyNode';
      item.command = {
        command: 'flagMatrix.clearByEnvSearch',
        title: 'Clear filter',
      };
      item.tooltip = 'Click to clear the filter.';
      return item;
    }

    if (node.kind === 'envGroup') {
      const matching = file.flags.filter(f => matchesFlagQuery(f.key, this._query));
      const counts = countEnabled(matching, node.env);
      const state = this.collapsedEnvs.has(node.env)
        ? vscode.TreeItemCollapsibleState.Collapsed
        : vscode.TreeItemCollapsibleState.Expanded;
      const item = new vscode.TreeItem(node.env, state);
      item.id = `flagMatrix.byEnv.env:${this._generation}:${node.env}`;
      item.iconPath = new vscode.ThemeIcon('layers');
      item.description = `(${counts.enabled}/${counts.total})`;
      item.contextValue = 'flagMatrix.envGroupNode';
      item.tooltip = `Flags enabled in ${node.env}: ${counts.enabled} of ${counts.total}`;
      return item;
    }

    if (node.kind === 'prefixGroup') {
      const matching = this.findGroup(node.prefix).filter(f => matchesFlagQuery(f.key, this._query));
      const counts = countEnabled(matching, node.env);
      const state = this.collapsedPrefixes.has(this.prefixKey(node.env, node.prefix))
        ? vscode.TreeItemCollapsibleState.Collapsed
        : vscode.TreeItemCollapsibleState.Expanded;
      const item = new vscode.TreeItem(node.prefix, state);
      item.iconPath = new vscode.ThemeIcon('folder');
      item.description = `(${counts.enabled}/${counts.total})`;
      item.contextValue = 'flagMatrix.prefixGroupNode';
      item.tooltip = `${node.prefix} in ${node.env}: ${counts.enabled} of ${counts.total} enabled`;
      return item;
    }

    const state = file.flags.find(f => f.key === node.key)?.envStates.get(node.env);
    const item = new vscode.TreeItem(
      flagLeafLabel(node.key, node.groupPrefix, this.separator()),
      vscode.TreeItemCollapsibleState.None,
    );
    item.description = state?.value === undefined ? 'not set' : stateMark(state.value);
    item.contextValue = 'flagMatrix.envNode';
    if (state && state.value !== undefined) {
      item.checkboxState = {
        state: state.value ? vscode.TreeItemCheckboxState.Checked : vscode.TreeItemCheckboxState.Unchecked,
        tooltip: `Toggle ${node.env} for '${node.key}'`,
      };
    }
    item.command = { command: 'flagMatrix.toggleEnv', title: 'Toggle', arguments: [node.key, node.env] };
    item.tooltip = `${node.key} — ${node.env}`;
    return item;
  }
}
