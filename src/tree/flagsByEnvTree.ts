import * as vscode from 'vscode';
import { countEnabled } from '../model';
import { FlagsService } from '../state/flagsService';
import { matchesFlagQuery, normalizeFilterQuery } from './filter';
import { stateMark } from './format';

export type ByEnvNode =
  | { readonly kind: 'envGroup'; readonly env: string }
  | { readonly kind: 'flagInEnv'; readonly env: string; readonly key: string }
  | { readonly kind: 'empty' };

/** "By Environment" view: what is enabled in each environment, at a glance. */
export class ByEnvTree implements vscode.TreeDataProvider<ByEnvNode> {
  private readonly _onDidChangeTreeData = new vscode.EventEmitter<ByEnvNode | undefined>();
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

  private matchingKeys(): string[] {
    const file = this._service.flagFile;
    if (!file) {
      return [];
    }
    return file.flags.filter(f => matchesFlagQuery(f.key, this._query)).map(f => f.key);
  }

  getChildren(node?: ByEnvNode): ByEnvNode[] {
    const file = this._service.flagFile;
    if (!file) {
      return [];
    }
    if (node === undefined) {
      const keys = this.matchingKeys();
      if (keys.length === 0 && this.hasFilter) {
        return [{ kind: 'empty' }];
      }
      return file.environments.map(env => ({ kind: 'envGroup', env }));
    }
    if (node.kind === 'envGroup') {
      return this.matchingKeys().map(key => ({ kind: 'flagInEnv', env: node.env, key }));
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
      const item = new vscode.TreeItem(node.env, vscode.TreeItemCollapsibleState.Expanded);
      item.iconPath = new vscode.ThemeIcon('layers');
      item.description = `(${counts.enabled}/${counts.total})`;
      item.contextValue = 'flagMatrix.envGroupNode';
      item.tooltip = `Flags enabled in ${node.env}: ${counts.enabled} of ${counts.total}`;
      return item;
    }

    const state = file.flags.find(f => f.key === node.key)?.envStates.get(node.env);
    const item = new vscode.TreeItem(node.key, vscode.TreeItemCollapsibleState.None);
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
