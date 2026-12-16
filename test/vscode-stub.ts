/**
 * Minimal runtime stub of the `vscode` module for unit tests.
 * The test bundle is built by esbuild with `alias: { vscode: this file }`,
 * so tests run under plain Node without the extension host. It covers just
 * the API surface the parser and tree providers touch at runtime.
 */
export class Position {
  constructor(
    public readonly line: number,
    public readonly character: number,
  ) {}
}

export class Range {
  constructor(
    public readonly start: Position,
    public readonly end: Position,
  ) {}
}

export class Uri {
  constructor(public readonly fsPath: string = 'feature-flags.ts') {}
}

export class EventEmitter<T> {
  private readonly _listeners: Array<(event: T) => void> = [];

  readonly event = (listener: (event: T) => void): { dispose(): void } => {
    this._listeners.push(listener);
    return {
      dispose: () => {
        const index = this._listeners.indexOf(listener);
        if (index >= 0) {
          this._listeners.splice(index, 1);
        }
      },
    };
  };

  fire(event: T): void {
    for (const listener of [...this._listeners]) {
      listener(event);
    }
  }

  dispose(): void {
    this._listeners.length = 0;
  }
}

export enum TreeItemCollapsibleState {
  None = 0,
  Collapsed = 1,
  Expanded = 2,
}

export enum TreeItemCheckboxState {
  Unchecked = 0,
  Checked = 1,
}

export class ThemeIcon {
  constructor(
    public readonly id: string,
    public readonly color?: unknown,
  ) {}
}

export class MarkdownString {
  supportHtml = false;
  constructor(public value: string = '') {}
}

export class TreeItem {
  id?: string;
  label: string;
  description?: string;
  tooltip?: unknown;
  iconPath?: unknown;
  contextValue?: string;
  command?: unknown;
  checkboxState?: unknown;

  constructor(
    label: string,
    public collapsibleState: TreeItemCollapsibleState = TreeItemCollapsibleState.None,
  ) {
    this.label = label;
  }
}

export const workspace = {
  workspaceFolders: undefined as unknown,
  asRelativePath: (path: unknown): string =>
    typeof path === 'string' ? path : ((path as { fsPath?: string })?.fsPath ?? String(path)),
  getWorkspaceFolder: (): undefined => undefined,
  getConfiguration: () => ({
    get: <T>(_key: string, defaultValue: T): T => defaultValue,
  }),
};
