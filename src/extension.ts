import * as vscode from 'vscode';
import { activateCore } from './core';
import { readConfig } from './config';
import { runFlagFileSetup } from './setup/flagSetup';

const PROBE_EXCLUDE = '{**/node_modules/**,**/.git/**}';

async function findFlagFile(): Promise<vscode.Uri | undefined> {
  const config = readConfig();
  const files = await vscode.workspace.findFiles(config.flagFileGlob, PROBE_EXCLUDE);
  files.sort((a, b) => a.fsPath.localeCompare(b.fsPath));
  if (files.length > 1) {
    void vscode.window.showWarningMessage(
      `Flag Matrix: ${files.length} files match ${config.flagFileGlob}; using ${vscode.workspace.asRelativePath(files[0])}.`,
    );
  }
  return files[0];
}

export async function activate(context: vscode.ExtensionContext): Promise<void> {
  let coreActivated = false;
  let activatedUri: vscode.Uri | undefined;

  // No flag file yet: stay dormant behind a cheap glob watcher. The (heavy)
  // `typescript` module is never loaded until a flag file actually appears.
  let dormant: vscode.Disposable[] = [];
  const disposeDormant = (): void => {
    for (const d of dormant) {
      d.dispose();
    }
    dormant = [];
  };

  const wake = (candidate: vscode.Uri): void => {
    if (coreActivated) {
      return;
    }
    coreActivated = true;
    activatedUri = candidate;
    disposeDormant();
    activateCore(context, candidate);
  };

  const attemptActivation = async (): Promise<void> => {
    if (coreActivated) {
      return;
    }
    const uri = await findFlagFile();
    if (uri) {
      wake(uri);
    }
  };

  const arm = (): void => {
    if (coreActivated) {
      return;
    }
    disposeDormant();
    const config = readConfig();
    const watcher = vscode.workspace.createFileSystemWatcher(config.flagFileGlob);
    dormant = [watcher, watcher.onDidCreate(wake), watcher.onDidChange(wake)];
  };

  // Setup stays available in both modes (the core never re-registers it),
  // so the flag file can be re-picked at any time. If core activates later,
  // its own registration replaces the flagMatrix.openFlagFile handler.
  const setupDeps = {
    isCoreActivated: () => coreActivated,
    activeFlagFileUri: () => activatedUri,
    attemptActivation,
  };

  context.subscriptions.push(
    vscode.commands.registerCommand('flagMatrix.setup', () => {
      void runFlagFileSetup(setupDeps);
    }),
    vscode.commands.registerCommand('flagMatrix.openFlagFile', async () => {
      const pick = await vscode.window.showWarningMessage(
        `Flag Matrix: no flag file matches ${readConfig().flagFileGlob} in this workspace.`,
        'Pick flag file…',
      );
      if (pick === 'Pick flag file…') {
        await runFlagFileSetup(setupDeps);
      }
    }),
  );

  await attemptActivation();

  arm();
  context.subscriptions.push(
    { dispose: disposeDormant },
    vscode.workspace.onDidChangeConfiguration(event => {
      if (!coreActivated && event.affectsConfiguration('flagMatrix')) {
        arm();
      }
    }),
  );
}
