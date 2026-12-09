import * as vscode from 'vscode';

/** One environment slot inside a flag entry, e.g. `dev: true`. */
export interface EnvState {
  readonly env: string;
  /**
   * `undefined` when the value is not a boolean literal, or when the flag
   * entry does not define this environment at all. Such slots cannot be
   * toggled and are surfaced as "not set".
   */
  readonly value: boolean | undefined;
  /** Range of the `true`/`false` literal inside the flag file. */
  readonly range: vscode.Range | undefined;
}

/** A single feature flag entry: `'my flag': { dev: true, ... }`. */
export interface FlagDef {
  readonly key: string;
  /** Range covering the whole entry (key + value object). */
  readonly range: vscode.Range;
  readonly envStates: ReadonlyMap<string, EnvState>;
}

/** Parsed state of the flag file. */
export interface FlagFile {
  readonly uri: vscode.Uri;
  readonly constantName: string;
  /** False when the file exists but no matching const declaration was found. */
  readonly constantFound: boolean;
  /** Environment names in first-seen order, or the configured override. */
  readonly environments: readonly string[];
  readonly flags: readonly FlagDef[];
}

/** One occurrence of a flag key inside a workspace file. */
export interface Usage {
  readonly key: string;
  readonly uri: vscode.Uri;
  readonly range: vscode.Range;
}

export interface UsageScanResult {
  /** Key → occurrences across the workspace (the flag file itself excluded). */
  readonly usagesByFlag: ReadonlyMap<string, readonly Usage[]>;
  /**
   * Occurrences of keys that are not defined in the flag file, scoped to
   * helper calls (`isFeatureEnabled('key')`) and direct object accesses
   * (`allowedFeatures['key']`).
   */
  readonly undefinedKeyUsages: readonly Usage[];
  readonly scannedFileCount: number;
}

export interface ProblemsModel {
  readonly undefinedKeyUsages: readonly Usage[];
  readonly unusedFlags: readonly FlagDef[];
}

/** Environment slots of a flag, in the canonical environment order. */
export function orderedEnvStates(file: FlagFile, flag: FlagDef): readonly EnvState[] {
  return file.environments.map(env => flag.envStates.get(env) ?? { env, value: undefined, range: undefined });
}

/** `(enabled/total)` counter for a group of flags in one environment. */
export function countEnabled(flags: readonly FlagDef[], env: string): { enabled: number; total: number } {
  let enabled = 0;
  for (const flag of flags) {
    const state = flag.envStates.get(env);
    if (state?.value === true) {
      enabled++;
    }
  }
  return { enabled, total: flags.length };
}
