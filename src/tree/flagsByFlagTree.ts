import * as vscode from 'vscode';
import { readConfig } from '../config';
import { EnvState, FlagDef, orderedEnvStates, Usage } from '../model';
import { FlagsService } from '../state/flagsService';
import { matchesFlagQuery, normalizeFilterQuery } from './filter';
import { stateLabel, stateMark } from './format';
import { FlagTreeEntry, flagLeafLabel, groupFlagsByPrefix } from './grouping';

export type ByFlagNode =
  | { readonly kind: 'group'; readonly prefix: string }
  | { readonly kind: 'flag'; readonly key: string; readonly groupPrefix?: string }
  | { readonly kind: 'env'; readonly key: string; readonly env: string }
  | { readonly kind: 'usages'; readonly key: string }
  | { readonly kind: 'usage'; readonly usage: Usage }
  | { readonly kind: 'empty' };

/** "By Flag" view: one row per flag, expandable to its environments and usages. */
export class ByFlagTree implements vscode.TreeDataProvider<ByFlagNode> {
  private readonly _onDidChangeTreeData = new vscode.EventEmitter<ByFlagNode | undefined>();
  readonly onDidChangeTreeData = this._onDidChangeTreeData.event;
  private _query = '';
  private _generation = 0;
  private readonly collapsedGroups = new Set<string>();
  private readonly collapsedFlags = new Set<string>();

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

  setGroupExpanded(prefix: string, expanded: boolean): void {
    if (expanded) {
      this.collapsedGroups.delete(prefix);
    } else {
      this.collapsedGroups.add(prefix);
    }
  }

  setFlagExpanded(key: string, expanded: boolean): void {
    if (expanded) {
      this.collapsedFlags.delete(key);
    } else {
      this.collapsedFlags.add(key);
    }
  }

  collapseAll(): void {
    const file = this._service.flagFile;
    if (!file) {
      return;
    }
    for (const entry of this.entries()) {
      if (entry.kind === 'group') {
        this.collapsedGroups.add(entry.prefix);
      }
    }
    for (const flag of file.flags) {
      this.collapsedFlags.add(flag.key);
    }
    // VS Code keeps the UI collapse state per tree item id; bumping the
    // generation changes root ids so items are recreated as Collapsed.
    this._generation++;
    this.fire();
  }

  fire(): void {
    this._onDidChangeTreeData.fire(undefined);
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

  getChildren(node?: ByFlagNode): ByFlagNode[] {
    const file = this._service.flagFile;
    if (!file) {
      return [];
    }
    if (node === undefined) {
      const nodes: ByFlagNode[] = [];
      for (const entry of this.entries()) {
        if (entry.kind === 'group') {
          if (entry.flags.some(f => matchesFlagQuery(f.key, this._query))) {
            nodes.push({ kind: 'group', prefix: entry.prefix });
          }
        } else if (matchesFlagQuery(entry.flag.key, this._query)) {
          nodes.push({ kind: 'flag', key: entry.flag.key });
        }
      }
      if (nodes.length === 0 && this.hasFilter) {
        return [{ kind: 'empty' }];
      }
      return nodes;
    }
    if (node.kind === 'group') {
      return this.findGroup(node.prefix)
        .filter(f => matchesFlagQuery(f.key, this._query))
        .map(f => ({ kind: 'flag', key: f.key, groupPrefix: node.prefix }));
    }
    if (node.kind === 'flag') {
      const flag = file.flags.find(f => f.key === node.key);
      if (!flag) {
        return [];
      }
      const children: ByFlagNode[] = orderedEnvStates(file, flag).map(({ env }) => ({
        kind: 'env',
        key: node.key,
        env,
      }));
      if ((this._service.usages.get(node.key)?.length ?? 0) > 0) {
        children.push({ kind: 'usages', key: node.key });
      }
      return children;
    }
    if (node.kind === 'usages') {
      return (this._service.usages.get(node.key) ?? []).map(usage => ({ kind: 'usage', usage }));
    }
    return [];
  }

  getTreeItem(node: ByFlagNode): vscode.TreeItem {
    if (node.kind === 'empty') {
      return this.emptyItem();
    }
    if (node.kind === 'group') {
      return this.groupItem(node.prefix);
    }
    if (node.kind === 'flag') {
      return this.flagItem(node.key, node.groupPrefix);
    }
    if (node.kind === 'usages') {
      return this.usagesItem(node.key);
    }
    if (node.kind === 'usage') {
      return this.usageItem(node.usage);
    }
    return this.envItem(node.key, node.env);
  }

  private groupItem(prefix: string): vscode.TreeItem {
    const matching = this.findGroup(prefix).filter(f => matchesFlagQuery(f.key, this._query));
    const state = this.collapsedGroups.has(prefix)
      ? vscode.TreeItemCollapsibleState.Collapsed
      : vscode.TreeItemCollapsibleState.Expanded;
    const item = new vscode.TreeItem(prefix, state);
    item.id = `flagMatrix.byFlag.group:${this._generation}:${prefix}`;
    item.iconPath = new vscode.ThemeIcon('folder');
    item.description = `(${matching.length})`;
    item.contextValue = 'flagMatrix.groupNode';
    item.tooltip = `${matching.length} flags under "${prefix}${this.separator()}"`;
    return item;
  }

  private emptyItem(): vscode.TreeItem {
    const item = new vscode.TreeItem(
      `No flags match "${this._query}"`,
      vscode.TreeItemCollapsibleState.None,
    );
    item.iconPath = new vscode.ThemeIcon('search');
    item.contextValue = 'flagMatrix.emptyNode';
    item.command = {
      command: 'flagMatrix.clearByFlagSearch',
      title: 'Clear filter',
    };
    item.tooltip = 'Click to clear the filter.';
    return item;
  }

  private flagItem(key: string, groupPrefix?: string): vscode.TreeItem {
    const file = this._service.flagFile;
    const flag = file?.flags.find(f => f.key === key);
    const envs: readonly EnvState[] = file && flag ? orderedEnvStates(file, flag) : [];
    const usageCount = this._service.usages.get(key)?.length ?? 0;
    const state = this.collapsedFlags.has(key)
      ? vscode.TreeItemCollapsibleState.Collapsed
      : vscode.TreeItemCollapsibleState.Expanded;

    const item = new vscode.TreeItem(
      flagLeafLabel(key, groupPrefix, this.separator()),
      state,
    );
    if (groupPrefix === undefined) {
      // Root flags need their own id so collapseAll can force a re-render;
      // nested flags inherit identity from their parent group's handle.
      item.id = `flagMatrix.byFlag.flag:${this._generation}:${key}`;
    }
    item.iconPath = new vscode.ThemeIcon('flag');
    item.description = envs.map(s => `${s.env} ${stateMark(s.value)}`).join('  ');
    item.contextValue = 'flagMatrix.flagNode';
    item.command = { command: 'flagMatrix.goToDefinition', title: 'Go to Definition', arguments: [key] };
    item.tooltip = this.flagTooltip(key, envs, usageCount);
    return item;
  }

  private envItem(key: string, env: string): vscode.TreeItem {
    const file = this._service.flagFile;
    const state = file?.flags.find(f => f.key === key)?.envStates.get(env);

    const item = new vscode.TreeItem(env, vscode.TreeItemCollapsibleState.None);
    item.contextValue = 'flagMatrix.envNode';
    if (state?.value === undefined) {
      item.description = 'not set';
    }
    if (state && state.value !== undefined) {
      item.checkboxState = {
        state: state.value ? vscode.TreeItemCheckboxState.Checked : vscode.TreeItemCheckboxState.Unchecked,
        tooltip: `Toggle ${env} for '${key}'`,
      };
    }
    item.command = { command: 'flagMatrix.toggleEnv', title: 'Toggle', arguments: [key, env] };
    item.tooltip = `${key} — ${env}`;
    return item;
  }

  private usagesItem(key: string): vscode.TreeItem {
    const count = this._service.usages.get(key)?.length ?? 0;
    const item = new vscode.TreeItem('Usages', vscode.TreeItemCollapsibleState.Collapsed);
    item.description = `(${count})`;
    item.iconPath = new vscode.ThemeIcon('symbol-reference');
    item.contextValue = 'flagMatrix.usageGroupNode';
    item.tooltip = `Occurrences of '${key}' in the workspace. The map is already computed by the usage sweep, so showing it costs nothing.`;
    return item;
  }

  private usageItem(usage: Usage): vscode.TreeItem {
    const item = new vscode.TreeItem(
      vscode.workspace.asRelativePath(usage.uri),
      vscode.TreeItemCollapsibleState.None,
    );
    item.description = `line ${usage.range.start.line + 1}`;
    item.iconPath = new vscode.ThemeIcon('go-to-file');
    item.contextValue = 'flagMatrix.usageNode';
    item.command = { command: 'flagMatrix.goToUsage', title: 'Open', arguments: [usage] };
    item.tooltip = `'${usage.key}' is used here — click to open.`;
    return item;
  }

  private flagTooltip(key: string, envs: readonly EnvState[], usageCount: number): vscode.MarkdownString {
    const lines = envs.map(s => `- ${s.env}: ${stateLabel(s.value)}`);
    lines.push(`- usages in workspace: ${usageCount}`);
    const md = new vscode.MarkdownString(`**${key}**\n\n${lines.join('\n')}`);
    md.supportHtml = false;
    return md;
  }
}
