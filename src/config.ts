import * as vscode from 'vscode';

export interface FlagMatrixConfig {
  readonly flagFileGlob: string;
  readonly constantName: string;
  readonly groupSeparator: string;
  readonly environments: readonly string[];
  readonly helperFunctionNames: readonly string[];
  readonly usageInclude: string;
  readonly usageExclude: readonly string[];
}

const DEFAULTS: FlagMatrixConfig = {
  flagFileGlob: '**/{flags,feature-flags,featureFlags}.ts',
  constantName: 'featureFlags',
  groupSeparator: '-',
  environments: [],
  helperFunctionNames: ['isFeatureEnabled'],
  usageInclude: '**/*.{ts,tsx,js,jsx,mjs,cjs}',
  usageExclude: [
    '**/node_modules/**',
    '**/dist/**',
    '**/build/**',
    '**/out/**',
    '**/.git/**',
    '**/coverage/**',
  ],
};

export type LocalFlagMatrixConfig = Partial<FlagMatrixConfig>;

/**
 * Local, per-machine configuration lives in VS Code's workspace storage
 * (`workspaceState`) — never in `.vscode/settings.json`, never committed to
 * the repo and never synced, so it stays private to this PC.
 *
 * Resolution order (highest first): local workspaceState override →
 * workspace folder settings → workspace settings → user settings → defaults.
 */
const LOCAL_CONFIG_STATE_KEY = 'flagMatrix.localConfig.v1';

type LocalConfigMap = Record<string, LocalFlagMatrixConfig>;

let state: vscode.Memento | undefined;
const localConfigChanged = new vscode.EventEmitter<void>();

/** Fires after local (workspaceState) configuration is written or cleared. */
export const onDidChangeLocalConfig = localConfigChanged.event;

export function initConfig(context: vscode.ExtensionContext): void {
  state = context.workspaceState;
}

function localScopeKey(scopeUri?: vscode.Uri): string | undefined {
  const folder = scopeUri
    ? vscode.workspace.getWorkspaceFolder(scopeUri)
    : vscode.workspace.workspaceFolders?.[0];
  return folder?.uri.toString();
}

function readLocalConfigMap(): LocalConfigMap {
  return state?.get<LocalConfigMap>(LOCAL_CONFIG_STATE_KEY, {}) ?? {};
}

export function readLocalConfig(scopeUri?: vscode.Uri): LocalFlagMatrixConfig {
  const key = localScopeKey(scopeUri);
  if (key === undefined) {
    return {};
  }
  return readLocalConfigMap()[key] ?? {};
}

export function hasLocalConfig(scopeUri?: vscode.Uri): boolean {
  return Object.keys(readLocalConfig(scopeUri)).length > 0;
}

export function readConfig(scopeUri?: vscode.Uri): FlagMatrixConfig {
  const cfg = vscode.workspace.getConfiguration('flagMatrix', scopeUri);
  const base: FlagMatrixConfig = {
    flagFileGlob: cfg.get<string>('flagFileGlob', DEFAULTS.flagFileGlob),
    constantName: cfg.get<string>('constantName', DEFAULTS.constantName),
    groupSeparator: cfg.get<string>('groupSeparator', DEFAULTS.groupSeparator),
    environments: cfg.get<string[]>('environments', [...DEFAULTS.environments]),
    helperFunctionNames: cfg.get<string[]>('helperFunctionNames', [...DEFAULTS.helperFunctionNames]),
    usageInclude: cfg.get<string>('usageInclude', DEFAULTS.usageInclude),
    usageExclude: cfg.get<string[]>('usageExclude', [...DEFAULTS.usageExclude]),
  };
  return { ...base, ...readLocalConfig(scopeUri) };
}

export async function saveLocalConfig(
  scopeUri: vscode.Uri | undefined,
  patch: LocalFlagMatrixConfig,
): Promise<void> {
  if (state === undefined) {
    throw new Error('Flag Matrix: configuration storage is not initialized.');
  }
  const key = localScopeKey(scopeUri);
  if (key === undefined) {
    throw new Error('Flag Matrix: open a workspace folder to store local configuration.');
  }
  const map = { ...readLocalConfigMap() };
  map[key] = { ...map[key], ...patch };
  await state.update(LOCAL_CONFIG_STATE_KEY, map);
  localConfigChanged.fire();
}

/**
 * Remove selected keys from the local override so lower-priority workspace
 * settings take effect for them. Remaining local overrides are preserved.
 */
export async function removeLocalConfigKeys(
  scopeUri: vscode.Uri | undefined,
  keys: readonly (keyof FlagMatrixConfig)[],
): Promise<void> {
  if (state === undefined) {
    return;
  }
  const key = localScopeKey(scopeUri);
  if (key === undefined) {
    return;
  }
  const map = { ...readLocalConfigMap() };
  const stored = map[key];
  if (stored === undefined) {
    return;
  }
  const current = { ...stored };
  let changed = false;
  for (const configKey of keys) {
    if (configKey in current) {
      delete current[configKey];
      changed = true;
    }
  }
  if (!changed) {
    return;
  }
  if (Object.keys(current).length === 0) {
    delete map[key];
  } else {
    map[key] = current;
  }
  await state.update(LOCAL_CONFIG_STATE_KEY, map);
  localConfigChanged.fire();
}

/** Clear all local Flag Matrix configuration (every workspace folder). */
export async function clearAllLocalConfig(): Promise<boolean> {
  if (state === undefined) {
    return false;
  }
  const map = readLocalConfigMap();
  if (Object.keys(map).length === 0) {
    return false;
  }
  await state.update(LOCAL_CONFIG_STATE_KEY, {});
  localConfigChanged.fire();
  return true;
}

/**
 * `findFiles` takes a single exclude glob: simple exclude patterns are
 * combined with brace alternation. `undefined` lets VS Code fall back to
 * the workspace's `files.exclude`/`search.exclude`.
 */
export function usageExcludeGlob(config: FlagMatrixConfig): string | undefined {
  if (config.usageExclude.length === 0) {
    return undefined;
  }
  return `{${config.usageExclude.join(',')}}`;
}
