/**
 * Minimal runtime stub of the `vscode` module for parser unit tests.
 * The test bundle is built by esbuild with `alias: { vscode: this file }`,
 * so tests run under plain Node without the extension host. The parser
 * only needs `Position`/`Range` at runtime (for token ranges).
 */
export class Position {
  constructor(
    public readonly line: number,
    public readonly character: number,
  ) {}
}

export class Range {
  constructor(
    public readonly start: Position,
    public readonly end: Position,
  ) {}
}

export class Uri {
  constructor(public readonly fsPath: string = 'feature-flags.ts') {}
}
