import * as vscode from 'vscode';
import { activateCore } from './core';
import {
  clearAllLocalConfig,
  initConfig,
  onDidChangeLocalConfig,
  readConfig,
} from './config';
import { runFlagFileSetup } from './setup/flagSetup';

const PROBE_EXCLUDE = '{**/node_modules/**,**/.git/**}';

async function findFlagFile(): Promise<vscode.Uri | undefined> {
  const folders = vscode.workspace.workspaceFolders;
  const files: vscode.Uri[] = [];
  if (folders !== undefined && folders.length > 0) {
    for (const folder of folders) {
      const config = readConfig(folder.uri);
      const matches = await vscode.workspace.findFiles(
        new vscode.RelativePattern(folder, config.flagFileGlob),
        PROBE_EXCLUDE,
      );
      files.push(...matches);
    }
  } else {
    const config = readConfig();
    files.push(...(await vscode.workspace.findFiles(config.flagFileGlob, PROBE_EXCLUDE)));
  }
  files.sort((a, b) => a.fsPath.localeCompare(b.fsPath));
  if (files.length > 1) {
    void vscode.window.showWarningMessage(
      `Flag Matrix: ${files.length} files match the configured flag glob; using ${vscode.workspace.asRelativePath(files[0])}.`,
    );
  }
  return files[0];
}

export async function activate(context: vscode.ExtensionContext): Promise<void> {
  initConfig(context);

  let coreActivated = false;
  let activatedUri: vscode.Uri | undefined;

  // No flag file yet: stay dormant behind cheap glob watchers. The (heavy)
  // `typescript` module is never loaded until a flag file actually appears.
  let dormant: vscode.Disposable[] = [];
  let dormantOpenFlagFile: vscode.Disposable | undefined;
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
    // The core registers its own flagMatrix.openFlagFile handler. VS Code
    // throws when a command id is registered twice, which would abort
    // activationCore midway and leave later commands unregistered.
    dormantOpenFlagFile?.dispose();
    dormantOpenFlagFile = undefined;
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
    const folders = vscode.workspace.workspaceFolders;
    const watchers: vscode.FileSystemWatcher[] = [];
    if (folders !== undefined && folders.length > 0) {
      for (const folder of folders) {
        const config = readConfig(folder.uri);
        watchers.push(
          vscode.workspace.createFileSystemWatcher(
            new vscode.RelativePattern(folder, config.flagFileGlob),
          ),
        );
      }
    } else {
      const config = readConfig();
      watchers.push(vscode.workspace.createFileSystemWatcher(config.flagFileGlob));
    }
    for (const watcher of watchers) {
      dormant.push(watcher, watcher.onDidCreate(wake), watcher.onDidChange(wake));
    }
  };

  // Setup stays available in both modes (the core never re-registers it),
  // so the flag file can be re-picked at any time. The dormant
  // flagMatrix.openFlagFile handler is disposed in wake() before the core
  // registers its own.
  const setupDeps = {
    isCoreActivated: () => coreActivated,
    activeFlagFileUri: () => activatedUri,
    attemptActivation,
  };

  context.subscriptions.push(
    vscode.commands.registerCommand('flagMatrix.setup', () => {
      void runFlagFileSetup(setupDeps);
    }),
    vscode.commands.registerCommand('flagMatrix.clearLocalConfig', async () => {
      const cleared = await clearAllLocalConfig();
      if (!cleared) {
        void vscode.window.showInformationMessage(
          'Flag Matrix: there is no local configuration to clear.',
        );
        return;
      }
      const choice = await vscode.window.showInformationMessage(
        'Flag Matrix: local configuration cleared. Workspace settings (if any) apply again.',
        'Reload Window',
      );
      if (choice === 'Reload Window') {
        void vscode.commands.executeCommand('workbench.action.reloadWindow');
      }
    }),
  );
  dormantOpenFlagFile = vscode.commands.registerCommand('flagMatrix.openFlagFile', async () => {
    const pick = await vscode.window.showWarningMessage(
      `Flag Matrix: no flag file matches ${readConfig().flagFileGlob} in this workspace.`,
      'Pick flag file…',
    );
    if (pick === 'Pick flag file…') {
      await runFlagFileSetup(setupDeps);
    }
  });
  context.subscriptions.push(dormantOpenFlagFile);

  await attemptActivation();

  arm();
  context.subscriptions.push(
    { dispose: disposeDormant },
    onDidChangeLocalConfig(() => {
      if (!coreActivated) {
        arm();
      }
    }),
    vscode.workspace.onDidChangeConfiguration(event => {
      if (!coreActivated && event.affectsConfiguration('flagMatrix')) {
        arm();
      }
    }),
  );
}
