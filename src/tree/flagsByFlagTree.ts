import * as vscode from 'vscode';
import { EnvState, orderedEnvStates, Usage } from '../model';
import { FlagsService } from '../state/flagsService';
import { matchesFlagQuery, normalizeFilterQuery } from './filter';
import { stateLabel, stateMark } from './format';

export type ByFlagNode =
  | { readonly kind: 'flag'; readonly key: string }
  | { readonly kind: 'env'; readonly key: string; readonly env: string }
  | { readonly kind: 'usages'; readonly key: string }
  | { readonly kind: 'usage'; readonly usage: Usage }
  | { readonly kind: 'empty' };

/** "By Flag" view: one row per flag, expandable to its environments and usages. */
export class ByFlagTree implements vscode.TreeDataProvider<ByFlagNode> {
  private readonly _onDidChangeTreeData = new vscode.EventEmitter<ByFlagNode | undefined>();
  readonly onDidChangeTreeData = this._onDidChangeTreeData.event;
  private _query = '';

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

  fire(): void {
    this._onDidChangeTreeData.fire(undefined);
  }

  getChildren(node?: ByFlagNode): ByFlagNode[] {
    const file = this._service.flagFile;
    if (!file) {
      return [];
    }
    if (node === undefined) {
      const flags = file.flags.filter(f => matchesFlagQuery(f.key, this._query));
      if (flags.length === 0 && this.hasFilter) {
        return [{ kind: 'empty' }];
      }
      return flags.map(f => ({ kind: 'flag', key: f.key }));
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
    if (node.kind === 'flag') {
      return this.flagItem(node.key);
    }
    if (node.kind === 'usages') {
      return this.usagesItem(node.key);
    }
    if (node.kind === 'usage') {
      return this.usageItem(node.usage);
    }
    return this.envItem(node.key, node.env);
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

  private flagItem(key: string): vscode.TreeItem {
    const file = this._service.flagFile;
    const flag = file?.flags.find(f => f.key === key);
    const envs: readonly EnvState[] = file && flag ? orderedEnvStates(file, flag) : [];
    const usageCount = this._service.usages.get(key)?.length ?? 0;

    const item = new vscode.TreeItem(key, vscode.TreeItemCollapsibleState.Expanded);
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
