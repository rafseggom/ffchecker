import * as vscode from 'vscode';

export interface FlagMatrixConfig {
  readonly flagFileGlob: string;
  readonly constantName: string;
  readonly environments: readonly string[];
  readonly helperFunctionNames: readonly string[];
  readonly usageInclude: string;
  readonly usageExclude: readonly string[];
}

export function readConfig(): FlagMatrixConfig {
  const cfg = vscode.workspace.getConfiguration('flagMatrix');
  return {
    flagFileGlob: cfg.get<string>('flagFileGlob', '**/{flags,feature-flags,featureFlags}.ts'),
    constantName: cfg.get<string>('constantName', 'featureFlags'),
    environments: cfg.get<string[]>('environments', []),
    helperFunctionNames: cfg.get<string[]>('helperFunctionNames', ['isFeatureEnabled']),
    usageInclude: cfg.get<string>('usageInclude', '**/*.{ts,tsx,js,jsx,mjs,cjs}'),
    usageExclude: cfg.get<string[]>('usageExclude', [
      '**/node_modules/**',
      '**/dist/**',
      '**/build/**',
      '**/out/**',
      '**/.git/**',
      '**/coverage/**',
    ]),
  };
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
