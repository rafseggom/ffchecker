import * as vscode from 'vscode';
import { FlagMatrixConfig, usageExcludeGlob } from '../config';
import { Usage, UsageScanResult } from '../model';
import { readFileText } from '../util/file';
import { TextIndex, escapeRegExp } from '../util/text';

/**
 * Matches any single-quoted, double-quoted or simple template string literal.
 * Flag keys are plain strings (often with spaces), so only exact quoted
 * matches count — no false positives from bare words in the code.
 */
const STRING_LITERAL_RE = /(['"`])([^'"`\n]*)\1/g;

/**
 * Scopes the "used but not defined" diagnostic so ordinary application
 * strings never end up in Problems: only helper calls
 * (`isFeatureEnabled('…')`) and direct object accesses
 * (`allowedFeatures['…']`) are considered.
 */
function callSiteRegexes(config: FlagMatrixConfig): RegExp[] {
  const keyClass = "[^'\"`\\n]";
  const quotedKey = `(['"\`])(${keyClass}*)\\2`;
  const regexes: RegExp[] = [];
  for (const helper of config.helperFunctionNames) {
    if (!helper) {
      continue;
    }
    regexes.push(new RegExp(`(${escapeRegExp(helper)}\\s*\\(\\s*)${quotedKey}`, 'g'));
  }
  regexes.push(new RegExp(`(${escapeRegExp(config.constantName)}\\s*\\[\\s*)${quotedKey}`, 'g'));
  return regexes;
}

const CONCURRENCY = 24;

/**
 * Single-pass workspace sweep. Every matching file is read once and scanned
 * in memory; `findFiles` never enters `node_modules`/`dist`/`build`/`out`/
 * `.git`/`coverage` (see `flagMatrix.usageExclude`).
 */
export async function scanUsages(
  flagFileUri: vscode.Uri,
  flagKeys: ReadonlySet<string>,
  config: FlagMatrixConfig,
): Promise<UsageScanResult> {
  const files = await vscode.workspace.findFiles(config.usageInclude, usageExcludeGlob(config));
  const callSites = callSiteRegexes(config);
  const usagesByFlag = new Map<string, Usage[]>();
  const undefinedKeyUsages: Usage[] = [];

  let cursor = 0;
  const worker = async (): Promise<void> => {
    for (;;) {
      const take = cursor++;
      if (take >= files.length) {
        return;
      }
      const uri = files[take];
      if (uri.toString() === flagFileUri.toString()) {
        continue;
      }
      const text = await readFileText(uri);
      if (text === undefined) {
        continue;
      }
      scanOneFile(uri, text, flagKeys, callSites, usagesByFlag, undefinedKeyUsages);
    }
  };
  const workers = Array.from({ length: Math.max(1, Math.min(CONCURRENCY, files.length)) }, () => worker());
  await Promise.all(workers);

  return { usagesByFlag, undefinedKeyUsages, scannedFileCount: files.length };
}

function scanOneFile(
  uri: vscode.Uri,
  text: string,
  flagKeys: ReadonlySet<string>,
  callSites: readonly RegExp[],
  usagesByFlag: Map<string, Usage[]>,
  undefinedKeyUsages: Usage[],
): void {
  let index: TextIndex | undefined;
  const rangeOf = (start: number, end: number): vscode.Range => {
    index ??= new TextIndex(text);
    return index.range(start, end);
  };

  // 1) Usages: every quoted string literal that exactly matches a flag key.
  STRING_LITERAL_RE.lastIndex = 0;
  for (let m = STRING_LITERAL_RE.exec(text); m !== null; m = STRING_LITERAL_RE.exec(text)) {
    const key = m[2];
    if (!flagKeys.has(key)) {
      continue;
    }
    const start = m.index + 1; // skip the opening quote
    const list = usagesByFlag.get(key) ?? [];
    list.push({ key, uri, range: rangeOf(start, start + key.length) });
    usagesByFlag.set(key, list);
  }

  // 2) Typo candidates: only helper calls and direct object accesses.
  for (const re of callSites) {
    re.lastIndex = 0;
    for (let m = re.exec(text); m !== null; m = re.exec(text)) {
      const key = m[3];
      if (flagKeys.has(key)) {
        continue;
      }
      const start = m.index + m[1].length + m[2].length;
      undefinedKeyUsages.push({ key, uri, range: rangeOf(start, start + key.length) });
    }
  }
}
