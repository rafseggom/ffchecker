import * as vscode from 'vscode';
import { onDidChangeLocalConfig, readConfig } from '../config';
import { parseFlagFile } from '../detector/flagFileParser';
import { FlagFile, ProblemsModel, Usage } from '../model';
import { buildAllEnvsEdit, buildEnvToggleEdit } from '../toggle/toggler';
import { scanUsages } from '../usage/usageScanner';
import { readFlagFileText } from '../util/file';

const REFRESH_DEBOUNCE_MS = 250;

/**
 * Owns the parsed flag file, the usage sweep and the problems model.
 * Trees and diagnostics subscribe to `onDidChange` and re-render on
 * every refresh (flag file change, editor keystrokes, toggles, commands).
 */
export class FlagsService implements vscode.Disposable {
  private readonly _onDidChange = new vscode.EventEmitter<void>();
  readonly onDidChange = this._onDidChange.event;

  private readonly _diagnostics = vscode.languages.createDiagnosticCollection('flagMatrix');
  private readonly _subscriptions: vscode.Disposable[] = [this._onDidChange, this._diagnostics];

  private _flagFile: FlagFile | null = null;
  private _usagesByFlag: ReadonlyMap<string, readonly Usage[]> = new Map();
  private _problems: ProblemsModel = { undefinedKeyUsages: [], unusedFlags: [] };
  private _refreshTimer: ReturnType<typeof setTimeout> | undefined;
  private _usageToken = 0;
  private _warnedNoConstant = false;
  private _warnedEmptyParse = false;
  private _watcherSubs: vscode.Disposable[] = [];

  constructor(private readonly _flagFileUri: vscode.Uri) {}

  get flagFileUri(): vscode.Uri {
    return this._flagFileUri;
  }

  get flagFile(): FlagFile | null {
    return this._flagFile;
  }

  get usages(): ReadonlyMap<string, readonly Usage[]> {
    return this._usagesByFlag;
  }

  get problems(): ProblemsModel {
    return this._problems;
  }

  start(): void {
    this.armWatcher();
    this._subscriptions.push(
      vscode.workspace.onDidChangeTextDocument(e => {
        // keeps the trees in sync while the flag file is being edited,
        // even before saving (unsaved buffers are the parse source of truth)
        if (e.document.uri.toString() === this._flagFileUri.toString()) {
          this.scheduleRefresh();
        }
      }),
      onDidChangeLocalConfig(() => {
        // Local (workspaceState) config changes apply immediately too.
        this.armWatcher();
        this.scheduleRefresh();
      }),
      vscode.workspace.onDidChangeConfiguration(e => {
        // flagMatrix.* settings changes (constantName, globs, helpers…) apply
        // immediately: re-arm the watcher and refresh — no reload needed
        if (e.affectsConfiguration('flagMatrix')) {
          this.armWatcher();
          this.scheduleRefresh();
        }
      }),
    );
    this.scheduleRefresh();
  }

  private armWatcher(): void {
    for (const d of this._watcherSubs) {
      d.dispose();
    }
    const config = readConfig(this._flagFileUri);
    const watcher = vscode.workspace.createFileSystemWatcher(config.flagFileGlob);
    const matches = (uri: vscode.Uri): boolean => uri.toString() === this._flagFileUri.toString();
    this._watcherSubs = [
      watcher,
      watcher.onDidCreate(uri => {
        if (matches(uri)) {
          this.scheduleRefresh();
        }
      }),
      watcher.onDidChange(uri => {
        if (matches(uri)) {
          this.scheduleRefresh();
        }
      }),
      watcher.onDidDelete(uri => {
        if (!matches(uri)) {
          return;
        }
        this._flagFile = null;
        this._usagesByFlag = new Map();
        this._problems = { undefinedKeyUsages: [], unusedFlags: [] };
        this._diagnostics.clear();
        this._onDidChange.fire();
      }),
    ];
  }

  scheduleRefresh(): void {
    if (this._refreshTimer !== undefined) {
      clearTimeout(this._refreshTimer);
    }
    this._refreshTimer = setTimeout(() => {
      this._refreshTimer = undefined;
      void this.refresh();
    }, REFRESH_DEBOUNCE_MS);
  }

  async refresh(): Promise<void> {
    const config = readConfig(this._flagFileUri);
    const text = await readFlagFileText(this._flagFileUri);
    if (text === undefined) {
      return;
    }

    const parsed = await parseFlagFile(this._flagFileUri, text, config.constantName, config.environments);

    if (parsed.flags.length > 0) {
      this._warnedNoConstant = false;
      this._warnedEmptyParse = false;
    } else if (!parsed.constantFound) {
      if (!this._warnedNoConstant) {
        this._warnedNoConstant = true;
        void vscode.window.showWarningMessage(
          `Flag Matrix: no const "${config.constantName}" found in ${vscode.workspace.asRelativePath(this._flagFileUri)}. Review the setting flagMatrix.constantName.`,
        );
      }
    } else if (!this._warnedEmptyParse) {
      // Defensive: the const exists but nothing parsed — never fail silently.
      this._warnedEmptyParse = true;
      void vscode.window.showWarningMessage(
        `Flag Matrix: const "${config.constantName}" was found in ${vscode.workspace.asRelativePath(this._flagFileUri)}, but no flag entries could be parsed. Entries should look like 'flag name': { dev: true }. If your file looks right, please report it: https://github.com/rafseggom/ffchecker/issues`,
      );
    }

    this._flagFile = parsed;
    this._onDidChange.fire();

    // The usage sweep runs after the trees update, so flags appear immediately.
    const token = ++this._usageToken;
    const keys = new Set(parsed.flags.map(f => f.key));
    const result = await scanUsages(this._flagFileUri, keys, config);
    if (token !== this._usageToken) {
      return; // superseded by a newer refresh
    }
    this._usagesByFlag = result.usagesByFlag;
    this._problems = {
      undefinedKeyUsages: result.undefinedKeyUsages,
      unusedFlags: parsed.flags.filter(f => (result.usagesByFlag.get(f.key)?.length ?? 0) === 0),
    };
    this.updateDiagnostics(parsed);
    this._onDidChange.fire();
  }

  private updateDiagnostics(parsed: FlagFile): void {
    this._diagnostics.clear();
    const byUri = new Map<string, vscode.Diagnostic[]>();
    const push = (uri: vscode.Uri, diagnostic: vscode.Diagnostic): void => {
      const list = byUri.get(uri.toString()) ?? [];
      list.push(diagnostic);
      byUri.set(uri.toString(), list);
    };
    const flagFileName = vscode.workspace.asRelativePath(parsed.uri);

    for (const usage of this._problems.undefinedKeyUsages) {
      const diagnostic = new vscode.Diagnostic(
        usage.range,
        `Flag key '${usage.key}' is used here but not defined in ${flagFileName}. Typo?`,
        vscode.DiagnosticSeverity.Warning,
      );
      diagnostic.source = 'Flag Matrix';
      diagnostic.relatedInformation = [
        new vscode.DiagnosticRelatedInformation(
          new vscode.Location(parsed.uri, new vscode.Range(0, 0, 0, 0)),
          `Flag definitions live in ${flagFileName}`,
        ),
      ];
      push(usage.uri, diagnostic);
    }

    for (const flag of this._problems.unusedFlags) {
      const diagnostic = new vscode.Diagnostic(
        flag.range,
        `Flag '${flag.key}' is defined but never used in the workspace. Candidate for cleanup?`,
        vscode.DiagnosticSeverity.Information,
      );
      diagnostic.source = 'Flag Matrix';
      push(parsed.uri, diagnostic);
    }

    for (const [uriString, list] of byUri) {
      this._diagnostics.set(vscode.Uri.parse(uriString), list);
    }
  }

  async toggleEnv(key: string, env: string): Promise<boolean> {
    const state = this._flagFile?.flags.find(f => f.key === key)?.envStates.get(env);
    if (!state || state.value === undefined) {
      return false;
    }
    return this.setEnv(key, env, !state.value);
  }

  async setEnv(key: string, env: string, target: boolean): Promise<boolean> {
    const config = readConfig(this._flagFileUri);
    const toggle = await buildEnvToggleEdit(this._flagFileUri, config.constantName, key, env, target);
    if (!toggle || toggle.edit.size === 0) {
      return false;
    }
    return vscode.workspace.applyEdit(toggle.edit);
  }

  async setAllEnvironments(key: string, target: boolean): Promise<boolean> {
    const config = readConfig(this._flagFileUri);
    const edit = await buildAllEnvsEdit(this._flagFileUri, config.constantName, key, target);
    if (!edit || edit.size === 0) {
      return false;
    }
    return vscode.workspace.applyEdit(edit);
  }

  async revealFlag(key: string): Promise<void> {
    const flag = this._flagFile?.flags.find(f => f.key === key);
    if (!flag) {
      return;
    }
    await this.revealRange(this._flagFileUri, flag.range);
  }

  async revealUsage(usage: Usage): Promise<void> {
    await this.revealRange(usage.uri, usage.range);
  }

  private async revealRange(uri: vscode.Uri, range: vscode.Range): Promise<void> {
    const doc = await vscode.workspace.openTextDocument(uri);
    await vscode.window.showTextDocument(doc, { selection: range });
  }

  dispose(): void {
    if (this._refreshTimer !== undefined) {
      clearTimeout(this._refreshTimer);
    }
    for (const d of this._watcherSubs) {
      d.dispose();
    }
    for (const d of this._subscriptions) {
      d.dispose();
    }
  }
}
