import * as vscode from 'vscode';
import { readConfig } from '../config';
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

/**
 * Plug-and-play setup: pick the flag file with a dialog, detect its exported
 * const (or ask), and write exactly the settings that are missing into the
 * workspace folder's `.vscode/settings.json` — comments and unrelated keys
 * are preserved by the configuration API.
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

  const config = readConfig();
  const scoped = vscode.workspace.getConfiguration('flagMatrix', pickedUri);
  let globWritten = false;
  let nameWritten = false;

  if (!(await globMatches(pickedUri, config.flagFileGlob))) {
    await scoped.update('flagFileGlob', relativeGlob, vscode.ConfigurationTarget.WorkspaceFolder);
    globWritten = true;
  }
  if (constName !== config.constantName) {
    await scoped.update('constantName', constName, vscode.ConfigurationTarget.WorkspaceFolder);
    nameWritten = true;
  }

  const changes = [
    globWritten ? 'flagFileGlob → ' + relativeGlob : undefined,
    nameWritten ? 'constantName → ' + constName : undefined,
  ].filter((entry): entry is string => entry !== undefined);

  if (changes.length === 0) {
    void vscode.window.showInformationMessage(
      `Flag Matrix: ${relativeGlob} (const ${constName}) was already configured.`,
    );
  } else {
    void vscode.window.showInformationMessage(`Flag Matrix configured: ${changes.join('  ·  ')}`);
  }

  if (deps.isCoreActivated()) {
    // The core is bound to one flag file for the session. A same-file
    // constant rename refreshes live via its settings listener; a different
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
