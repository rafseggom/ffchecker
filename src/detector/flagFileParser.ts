import type * as ts from 'typescript';
import * as vscode from 'vscode';
import { loadTs } from '../util/lazyTs';
import { TextIndex } from '../util/text';
import { EnvState, FlagDef, FlagFile } from '../model';

/**
 * Strips the expression wrappers that commonly surround an object literal
 * initializer: `as T`, `satisfies T`, `!` and parentheses. Without this, a
 * flag file like `export const X = { ... } as SomeMap;` would parse 0
 * flags — silently, because the const WAS found.
 *
 * Takes the TypeScript module as a parameter: this file only has a
 * type-only import (the real module is loaded lazily via `loadTs`), so a
 * module-level value reference would be undefined at runtime.
 */
export function unwrapExpression(ts: typeof import('typescript'), node: ts.Node): ts.Node {
  let current = node;
  while (
    ts.isAsExpression(current) ||
    ts.isSatisfiesExpression(current) ||
    ts.isNonNullExpression(current) ||
    ts.isParenthesizedExpression(current)
  ) {
    current = current.expression;
  }
  return current;
}

/**
 * Parses the flag file with the real TypeScript parser and returns the
 * flag × environment matrix with the exact ranges of every `true`/`false`
 * token, so toggles can be surgical text edits.
 */
export async function parseFlagFile(
  uri: vscode.Uri,
  text: string,
  constantName: string,
  environmentOverride: readonly string[] = [],
): Promise<FlagFile> {
  const ts = await loadTs();
  const source = ts.createSourceFile(uri.fsPath, text, ts.ScriptTarget.Latest, /*setParentNodes*/ true, ts.ScriptKind.TS);
  const index = new TextIndex(text);

  let constantFound = false;
  const flags: FlagDef[] = [];
  const envOrder: string[] = [];
  const envSeen = new Set<string>();

  const recordEnv = (env: string): void => {
    if (!envSeen.has(env)) {
      envSeen.add(env);
      envOrder.push(env);
    }
  };

  const propertyName = (node: ts.PropertyName): string | undefined => {
    if (ts.isStringLiteral(node) || ts.isNoSubstitutionTemplateLiteral(node) || ts.isIdentifier(node)) {
      return node.text;
    }
    return undefined;
  };

  const collectFlags = (initializer: ts.ObjectLiteralExpression): void => {
    for (const property of initializer.properties) {
      if (!ts.isPropertyAssignment(property)) {
        continue;
      }
      const key = propertyName(property.name);
      if (key === undefined) {
        continue;
      }

      const envStates = new Map<string, EnvState>();
      const entry = property.initializer;
      if (ts.isObjectLiteralExpression(entry)) {
        for (const envProp of entry.properties) {
          if (!ts.isPropertyAssignment(envProp)) {
            continue;
          }
          const env = propertyName(envProp.name);
          if (env === undefined) {
            continue;
          }
          recordEnv(env);

          const init = envProp.initializer;
          let value: boolean | undefined;
          let range: vscode.Range | undefined;
          if (init.kind === ts.SyntaxKind.TrueKeyword) {
            value = true;
            range = index.range(init.getStart(source), init.end);
          } else if (init.kind === ts.SyntaxKind.FalseKeyword) {
            value = false;
            range = index.range(init.getStart(source), init.end);
          }
          envStates.set(env, { env, value, range });
        }
      }

      flags.push({
        key,
        range: index.range(property.getStart(source), property.end),
        envStates,
      });
    }
  };

  const visit = (node: ts.Node): void => {
    if (ts.isVariableDeclaration(node) && ts.isIdentifier(node.name) && node.name.text === constantName) {
      constantFound = true;
      if (node.initializer !== undefined) {
        const initializer = unwrapExpression(ts, node.initializer);
        if (ts.isObjectLiteralExpression(initializer)) {
          collectFlags(initializer);
        }
      }
    }
    node.forEachChild(visit);
  };
  visit(source);

  const environments = environmentOverride.length > 0 ? environmentOverride : envOrder;

  return { uri, constantName, constantFound, environments, flags };
}
