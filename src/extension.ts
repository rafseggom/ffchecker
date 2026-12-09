import * as vscode from 'vscode';
import { activateCore } from './core';
import { readConfig } from './config';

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

  const uri = await findFlagFile();
  if (uri) {
    activateCore(context, uri);
    return;
  }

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
    disposeDormant();
    activateCore(context, candidate);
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

  // While dormant, the palette command at least tells the user what is missing.
  // If core activates later, its own registration replaces this handler.
  context.subscriptions.push(
    vscode.commands.registerCommand('flagMatrix.openFlagFile', () => {
      void vscode.window.showWarningMessage(
        `Flag Matrix: no flag file matches ${readConfig().flagFileGlob} in this workspace.`,
      );
    }),
  );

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
