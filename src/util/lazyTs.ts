/**
 * The `typescript` package (~9 MB) is an *external* (not bundled) dependency
 * on purpose. This accessor only `require`s it when a flag file is actually
 * parsed, so:
 *
 * - activation cost for workspaces without a flag file is zero;
 * - the extension bundle stays small (esbuild marks `typescript` external).
 */
let tsModule: Promise<typeof import('typescript')> | undefined;

export function loadTs(): Promise<typeof import('typescript')> {
  tsModule ??= import('typescript');
  return tsModule;
}
