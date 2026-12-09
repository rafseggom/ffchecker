import * as vscode from 'vscode';

const MAX_SCAN_BYTES = 2 * 1024 * 1024; // skip very large files in the usage sweep

/**
 * Current text of the flag file. Prefers the (possibly dirty) content of an
 * open editor over the on-disk file, so toggles and trees always agree with
 * what the user is looking at.
 */
export async function readFlagFileText(uri: vscode.Uri): Promise<string | undefined> {
  const doc = vscode.workspace.textDocuments.find(d => d.uri.toString() === uri.toString());
  if (doc) {
    return doc.getText();
  }
  return readFileText(uri);
}

/** UTF-8 text of a file, or `undefined` if unreadable or over the size cap. */
export async function readFileText(uri: vscode.Uri, maxBytes: number = MAX_SCAN_BYTES): Promise<string | undefined> {
  try {
    const stat = await vscode.workspace.fs.stat(uri);
    if (stat.size > maxBytes) {
      return undefined;
    }
    const bytes = await vscode.workspace.fs.readFile(uri);
    return new TextDecoder('utf-8').decode(bytes);
  } catch {
    return undefined;
  }
}
