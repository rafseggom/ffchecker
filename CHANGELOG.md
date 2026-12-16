# Changelog

## 0.5.2 (2026-12-16)

- **Fixed**: **Collapse All** in every view (By Flag, By Environment, Problems)
  did nothing. VS Code preserves the visual expanded/collapsed state of tree
  items whose identity (`handle`) does not change across a refresh, so updating
  the `collapsibleState` alone was ignored. Root tree items now carry ids with
  a collapse generation counter, forcing VS Code to recreate rows as collapsed
  when the button is pressed while normal refreshes keep expansion state intact.

## 0.5.1 (2026-12-15)

- **Fixed**: navigating to a flag definition or usage (`flagMatrix.goToDefinition`,
  `flagMatrix.goToUsage`) could fail with *command not found* after the extension
  woke up from dormant mode. The dormant `flagMatrix.openFlagFile` handler is now
  disposed before the core registers its own, so VS Code no longer aborts
  activation midway on a duplicate command registration and all commands get
  registered.

## 0.5.0 (2026-12-15)

- **Prefix folder tree**: flags sharing the part before the first separator
  (e.g. `tienda-carro`, `tienda-escaparate`, `tienda-chat`) are grouped under a
  collapsible `tienda` folder in **By Flag** and **By Environment**. Groups
  need at least two flags sharing the prefix; child labels drop the redundant
  prefix while tooltips/actions keep the full flag key. Configurable via
  `flagMatrix.groupSeparator` (default `-`, empty string disables grouping).
- **Collapse All** button in every view title bar (By Flag, By Environment,
  Problems). Expansion state is tracked so refreshes/toggles keep collapsed
  groups closed, just like the VS Code file explorer's collapse all.
- Search filters compose with grouping: groups stay in place while filtering
  and their counters reflect the number of matching flags.

## 0.4.0 (2026-12-15)

- **Per-view search**: every view (**By Flag**, **By Environment** and
  **Problems**) now has its own search button in the title bar. Filter flags
  by full or partial name (case-insensitive substring), with live filtering
  while typing, result counter in the view header, clear button when active,
  and independent filters per view. Empty results show a clickable
  “No flags match…” row instead of the welcome screen.

## 0.3.0 (2026-12-15)

- **Local or shared setup**: after picking the flag file and confirming the
  exported const, the wizard now asks where the configuration should live.
  **This PC only (recommended)** stores it in VS Code's local workspace
  storage — never written to `.vscode/settings.json`, never committed or
  synced. **Workspace settings** keeps the previous behaviour of writing
  `.vscode/settings.json` for the team. Local overrides take precedence
  over workspace settings per folder, and are applied live without reload.
- New command `Flag Matrix: Clear Local Configuration` to remove the local
  override and fall back to workspace/user settings.

## 0.2.0 (2026-12-09)

- **Plug-and-play setup**: when no flag file matches, the Flag Matrix views
  offer **Pick your flag file…** — pick the file in a dialog, confirm the
  exported const (candidates are detected from the file itself, or type
  the name), and the missing `flagMatrix.flagFileGlob` /
  `flagMatrix.constantName` settings are written into the workspace
  folder's `.vscode/settings.json` for you, preserving existing content.
  Also available as `Flag Matrix: Pick Flag File…` in the command palette;
  it can re-point the extension at any time (offering a reload when the
  active flag file changes).
- Welcome views: fixed stale text that told users to create a const named
  `allowedFeatures` (the documented default is `featureFlags`).
- Setup detector (exported const candidates, parser-based, handles
  `as`/`satisfies`/parenthesized wrappers) with its own unit-test suite.
- README: banner, Marketplace badges, setup walkthrough.

## 0.1.3 (2026-12-09)

- **Fixed**: flag files whose exported const wraps the object literal in an
  assertion — `as SomeType`, `as const`, `satisfies …`, `!` or parentheses —
  parsed 0 flags and left the **By Flag** view silently empty. The parser
  now unwraps those expressions before parsing.
- Defensive warning: if the const is found but no flag entries parse, the
  extension says so instead of showing an empty tree.
- Parser unit-test suite (`node:test` via an esbuild test bundle with a
  tiny `vscode` stub): fixtures for plain, `as`, `as const`, `satisfies`,
  `!`, parenthesized, chained wrappers and a non-literal initializer.
  Runs on every push and before publishing.

## 0.1.2 (2026-12-09)

- `flagMatrix.*` settings changes now apply **immediately**: the file watcher
  is re-armed and the trees refresh on save — no manual reload needed

## 0.1.1 (2026-12-09)

Fixes the first Marketplace listing, which was uploaded from a pre-release
build before the automated pipeline was in place:

- MIT license (file + `license` field in `package.json`)
- Marketplace listing icon (`media/icon.png`, 256×256)
- README packaging notes: Trusted Publishing (OIDC), no PAT

No extension code changes.

## 0.1.0 (2026-12-09)

First public release.

- Preset detector for TypeScript flag objects: any exported `const` mapping
  flag keys to `{ environment: boolean }` — file glob, constant name and
  helper names are configurable; environments are auto-detected
- **By Flag** view: per-environment summary, one checkbox per environment
  and an **Usages (N)** node with every workspace occurrence of the flag
  (file · line, click to open) at zero extra cost
- **By Environment** view: what is enabled in each environment, at a glance
- **Problems**: keys used but not defined (scoped to helper calls and
  direct object accesses) and flags defined but never used, in both a tree
  view and the standard Problems panel
- Surgical toggling via `WorkspaceEdit`: format-preserving, single undo
  step, visible in the SCM diff — 100% local, no account, no cloud
- Workspace usage sweep: single pass over quoted string literals, excludes
  `node_modules`/`dist`/`build`/`out`/`.git`/`coverage`
- `typescript` ships as an external, lazy dependency: workspaces without a
  flag file never load it; the bundled extension code is ~17 KB
- CI: typecheck + production build on every push; Marketplace publish on
  `v*` tags via Trusted Publishing (OIDC, no PAT), with the `.vsix`
  attached to the GitHub Release
- MIT licensed
