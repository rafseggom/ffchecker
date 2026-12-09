import type * as ts from 'typescript';
import { loadTs } from '../util/lazyTs';
import { unwrapExpression } from './flagFileParser';

export interface ConstCandidate {
  readonly name: string;
  /** Entries shaped like a flag: property → object with at least one boolean. */
  readonly flagEntryCount: number;
}

/**
 * Setup-time helper: lists every exported `const` in a candidate flag file
 * whose initializer is (or unwraps to) an object literal, ranked by how many
 * entries look like flags. Powers the "which const holds your flags?" pick.
 *
 * Loads the (lazy) TypeScript parser: acceptable here because setup is an
 * explicit, one-off user action — and if it succeeds, the flag file will be
 * parsed anyway.
 */
export async function findExportedConstCandidates(text: string): Promise<ConstCandidate[]> {
  const ts = await loadTs();
  const source = ts.createSourceFile(
    'candidate-flag-file.ts',
    text,
    ts.ScriptTarget.Latest,
    /*setParentNodes*/ false,
    ts.ScriptKind.TS,
  );

  const isBooleanLiteral = (node: ts.Expression): boolean =>
    node.kind === ts.SyntaxKind.TrueKeyword || node.kind === ts.SyntaxKind.FalseKeyword;

  const countFlagEntries = (initializer: ts.ObjectLiteralExpression): number => {
    let count = 0;
    for (const property of initializer.properties) {
      if (!ts.isPropertyAssignment(property) || !ts.isObjectLiteralExpression(property.initializer)) {
        continue;
      }
      const looksLikeEnvMap = property.initializer.properties.some(
        envProp => ts.isPropertyAssignment(envProp) && isBooleanLiteral(envProp.initializer),
      );
      if (looksLikeEnvMap) {
        count += 1;
      }
    }
    return count;
  };

  const candidates: ConstCandidate[] = [];
  const visit = (node: ts.Node): void => {
    if (
      ts.isVariableStatement(node) &&
      node.modifiers?.some(m => m.kind === ts.SyntaxKind.ExportKeyword) === true &&
      !node.modifiers.some(m => m.kind === ts.SyntaxKind.DeclareKeyword)
    ) {
      for (const declaration of node.declarationList.declarations) {
        if (!ts.isIdentifier(declaration.name) || declaration.initializer === undefined) {
          continue;
        }
        const initializer = unwrapExpression(ts, declaration.initializer);
        if (ts.isObjectLiteralExpression(initializer)) {
          candidates.push({
            name: declaration.name.text,
            flagEntryCount: countFlagEntries(initializer),
          });
        }
      }
    }
    node.forEachChild(visit);
  };
  visit(source);

  // Most flag-like first (so the first quick-pick item is the likely answer);
  // ties break alphabetically for a stable order.
  candidates.sort((a, b) => b.flagEntryCount - a.flagEntryCount || a.name.localeCompare(b.name));
  return candidates;
}
