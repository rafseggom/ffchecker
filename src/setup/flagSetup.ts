import * as vscode from 'vscode';
import {
  hasLocalConfig,
  readConfig,
  removeLocalConfigKeys,
  saveLocalConfig,
} from '../config';
import { findExportedConstCandidates } from '../detector/exportedConsts';
import { readFileText } from '../util/file';

const PROBE_EXCLUDE = '{**/node_modules/**,**/.git/**}';
const IDENTIFIER = /^[A-Za-z_$][A-Za-z0-9_$]*$/;

/** How the activation layer cooperates with the setup wizard. */
export interface FlagSetupDeps {
  /** True once the full tree/diagnostic core is live for one flag file. */
  isCoreActivated(): boolean;
  /** The flag file the core is bound to, if activated. */
  activeFlagFileUri(): vscode.Uri | undefined;
  /** Dormant mode: re-run the glob scan and activate the core on a match. */
  attemptActivation(): Promise<void>;
}

interface ConstPick extends vscode.QuickPickItem {
  readonly constName?: string;
}

type ConfigScope = 'local' | 'workspace';

interface ScopePick extends vscode.QuickPickItem {
  readonly scope: ConfigScope;
}

/**
 * Workspace-folder-relative path of `uri` with forward slashes — a valid,
 * exact-match glob for `findFiles`. `undefined` if the file lives outside
 * every workspace folder (globs are workspace-relative).
 */
function workspaceRelativeGlob(uri: vscode.Uri): string | undefined {
  if (vscode.workspace.getWorkspaceFolder(uri) === undefined) {
    return undefined;
  }
  return vscode.workspace.asRelativePath(uri, /*includeWorkspaceFolder*/ false).replace(/\\/g, '/');
}

/** Does the current `flagFileGlob` already locate `uri`? */
async function globMatches(uri: vscode.Uri, glob: string): Promise<boolean> {
  if (glob.trim() === '') {
    return false;
  }
  try {
    const files = await vscode.workspace.findFiles(glob, PROBE_EXCLUDE);
    return files.some(f => f.toString() === uri.toString());
  } catch {
    return false; // malformed user glob → treat as "needs fixing"
  }
}

async function pickFlagFile(): Promise<vscode.Uri | undefined> {
  const picked = await vscode.window.showOpenDialog({
    title: 'Flag Matrix: choose your flag file',
    canSelectMany: false,
    openLabel: 'Select flag file',
    defaultUri: vscode.workspace.workspaceFolders?.[0]?.uri,
    filters: { 'Flag file': ['ts', 'tsx', 'js', 'jsx', 'mjs', 'cjs'] },
  });
  return picked?.[0];
}

async function chooseConstantName(candidates: readonly ConstPick[]): Promise<string | undefined> {
  if (candidates.length === 0) {
    return vscode.window.showInputBox({
      title: 'Flag Matrix: flag constant name',
      prompt: 'No exported const object was detected. Type the name of the exported const that holds the flags.',
      placeHolder: 'e.g. featureFlags',
      validateInput: value =>
        IDENTIFIER.test(value) ? undefined : 'Enter a valid identifier (letters, digits, _, $).',
    });
  }

  const items: ConstPick[] = [
    ...candidates.map(c => ({
      constName: c.constName,
      label: c.label,
      description: c.description,
    })),
    { label: '$(edit) Type a different const name…' },
  ];
  const choice = await vscode.window.showQuickPick(items, {
    title: 'Flag Matrix: which exported const holds your flags?',
    placeHolder: 'Pick the const that maps flag keys to environments',
  });
  if (choice === undefined) {
    return undefined;
  }
  if (choice.constName !== undefined) {
    return choice.constName;
  }
  return vscode.window.showInputBox({
    title: 'Flag Matrix: flag constant name',
    prompt: 'Name of the exported const that holds the flags.',
    placeHolder: 'e.g. featureFlags',
    validateInput: value =>
      IDENTIFIER.test(value) ? undefined : 'Enter a valid identifier (letters, digits, _, $).',
  });
}

async function chooseConfigScope(pickedUri: vscode.Uri): Promise<ConfigScope | undefined> {
  const localExists = hasLocalConfig(pickedUri);
  const items: ScopePick[] = [
    {
      scope: 'local',
      label: 'This PC only (recommended)',
      description: localExists ? 'update local config' : 'not committed · not shared',
      detail:
        'Saved in VS Code local workspace storage. Nothing is written to .vscode/settings.json and nothing goes to the repo.',
    },
    {
      scope: 'workspace',
      label: 'Workspace settings (.vscode/settings.json)',
      description: 'committed · shared with the team',
      detail:
        'Written to this workspace folder so everyone who opens the repo gets the same setup.',
    },
  ];
  const choice = await vscode.window.showQuickPick(items, {
    title: 'Flag Matrix: where should this configuration live?',
    placeHolder: 'Pick local for just your PC, or workspace to share it with the team',
  });
  return choice?.scope;
}

/**
 * Plug-and-play setup: pick the flag file with a dialog, detect its exported
 * const (or ask), choose whether the config stays local to this PC or is
 * shared in the workspace's `.vscode/settings.json`, and write it.
 */
export async function runFlagFileSetup(deps: FlagSetupDeps): Promise<void> {
  if (vscode.workspace.workspaceFolders === undefined) {
    void vscode.window.showWarningMessage(
      'Flag Matrix: open a workspace folder first — the flag file must live inside it.',
    );
    return;
  }

  const pickedUri = await pickFlagFile();
  if (pickedUri === undefined) {
    return;
  }

  const relativeGlob = workspaceRelativeGlob(pickedUri);
  if (relativeGlob === undefined) {
    void vscode.window.showWarningMessage(
      'Flag Matrix: the flag file must live inside a workspace folder, because settings globs are workspace-relative.',
    );
    return;
  }

  const text = await readFileText(pickedUri);
  if (text === undefined) {
    void vscode.window.showWarningMessage(
      `Flag Matrix: could not read ${relativeGlob}. Is the file accessible?`,
    );
    return;
  }

  const detected = await findExportedConstCandidates(text);
  const constName = await chooseConstantName(
    detected.map(c => ({
      constName: c.name,
      label: c.name,
      description: c.flagEntryCount > 0 ? `${c.flagEntryCount} flag entries` : 'no flag-like entries',
    })),
  );
  if (constName === undefined || constName.trim() === '') {
    return;
  }

  const scope = await chooseConfigScope(pickedUri);
  if (scope === undefined) {
    return;
  }

  let globWritten = false;
  let localWritten = false;
  const changes: string[] = [];

  if (scope === 'local') {
    await saveLocalConfig(pickedUri, {
      flagFileGlob: relativeGlob,
      constantName: constName,
    });
    localWritten = true;
    changes.push('flagFileGlob → ' + relativeGlob, 'constantName → ' + constName);
  } else {
    // A local override would shadow the shared workspace settings; drop the
    // two keys we are about to write so the team config takes effect.
    await removeLocalConfigKeys(pickedUri, ['flagFileGlob', 'constantName']);

    const config = readConfig(pickedUri);
    const scoped = vscode.workspace.getConfiguration('flagMatrix', pickedUri);
    let nameWritten = false;

    if (!(await globMatches(pickedUri, config.flagFileGlob))) {
      await scoped.update('flagFileGlob', relativeGlob, vscode.ConfigurationTarget.WorkspaceFolder);
      globWritten = true;
    }
    if (constName !== config.constantName) {
      await scoped.update('constantName', constName, vscode.ConfigurationTarget.WorkspaceFolder);
      nameWritten = true;
    }

    if (globWritten) {
      changes.push('flagFileGlob → ' + relativeGlob);
    }
    if (nameWritten) {
      changes.push('constantName → ' + constName);
    }
  }

  if (changes.length === 0) {
    void vscode.window.showInformationMessage(
      `Flag Matrix: ${relativeGlob} (const ${constName}) was already configured in workspace settings.`,
    );
  } else if (localWritten) {
    void vscode.window.showInformationMessage(
      `Flag Matrix configured locally (this PC only): ${changes.join('  ·  ')}`,
    );
  } else {
    void vscode.window.showInformationMessage(`Flag Matrix configured: ${changes.join('  ·  ')}`);
  }

  if (deps.isCoreActivated()) {
    // The core is bound to one flag file for the session. A same-file
    // constant rename refreshes live via its config listener; a different
    // flag file needs a fresh activation, so offer a reload.
    const sameFile = deps.activeFlagFileUri()?.toString() === pickedUri.toString();
    if (globWritten || !sameFile) {
      const choice = await vscode.window.showInformationMessage(
        'Flag Matrix: settings updated. Reload the window to watch the selected flag file.',
        'Reload Window',
      );
      if (choice === 'Reload Window') {
        void vscode.commands.executeCommand('workbench.action.reloadWindow');
      }
    }
    return;
  }

  await deps.attemptActivation();
}
