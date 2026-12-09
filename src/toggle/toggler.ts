import * as vscode from 'vscode';
import { parseFlagFile } from '../detector/flagFileParser';
import { readFlagFileText } from '../util/file';

export interface EnvToggle {
  readonly edit: vscode.WorkspaceEdit;
  readonly newValue: boolean;
}

/**
 * Builds a `WorkspaceEdit` that flips (or forces) one flag × environment
 * boolean. The edit replaces exactly the `true`/`false` token: formatting,
 * comments and order are untouched, and a single undo step reverts it.
 */
export async function buildEnvToggleEdit(
  uri: vscode.Uri,
  constantName: string,
  key: string,
  env: string,
  force?: boolean,
): Promise<EnvToggle | undefined> {
  const text = await readFlagFileText(uri);
  if (text === undefined) {
    return undefined;
  }
  const parsed = await parseFlagFile(uri, text, constantName, []);
  const state = parsed.flags.find(f => f.key === key)?.envStates.get(env);
  if (!state || state.value === undefined || state.range === undefined) {
    return undefined;
  }

  const newValue = force ?? !state.value;
  const edit = new vscode.WorkspaceEdit();
  if (newValue !== state.value) {
    edit.replace(uri, state.range, newValue ? 'true' : 'false');
  }
  return { edit, newValue };
}

/**
 * Builds a single `WorkspaceEdit` that sets every environment of a flag,
 * so "enable/disable in all environments" is one atomic, one-undo-step edit.
 */
export async function buildAllEnvsEdit(
  uri: vscode.Uri,
  constantName: string,
  key: string,
  target: boolean,
): Promise<vscode.WorkspaceEdit | undefined> {
  const text = await readFlagFileText(uri);
  if (text === undefined) {
    return undefined;
  }
  const parsed = await parseFlagFile(uri, text, constantName, []);
  const flag = parsed.flags.find(f => f.key === key);
  if (!flag) {
    return undefined;
  }

  const edit = new vscode.WorkspaceEdit();
  for (const state of flag.envStates.values()) {
    if (state.value === undefined || state.range === undefined) {
      continue;
    }
    if (state.value !== target) {
      edit.replace(uri, state.range, target ? 'true' : 'false');
    }
  }
  return edit;
}
