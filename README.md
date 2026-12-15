<p align="center">
  <img src="media/banner.png" alt="Flag Matrix — local feature flag explorer for VS Code" width="768">
</p>

<p align="center">
  <a href="https://marketplace.visualstudio.com/items?itemName=rafseggom.flag-matrix"><img src="https://img.shields.io/visual-studio-marketplace/v/rafseggom.flag-matrix" alt="Marketplace version"></a>
  <a href="https://marketplace.visualstudio.com/items?itemName=rafseggom.flag-matrix"><img src="https://img.shields.io/visual-studio-marketplace/i/rafseggom.flag-matrix" alt="Installs"></a>
  <a href="LICENSE"><img src="https://img.shields.io/badge/license-MIT-blue" alt="License: MIT"></a>
</p>

Local feature flag explorer for VS Code. Your flags live in your code —
Flag Matrix shows them all, lets you toggle them per environment with one
click, and keeps the flag file honest. No account, no cloud, no magic:
toggles are ordinary, undoable text edits you can see in your SCM diff.

## Why

The official extensions from LaunchDarkly, ConfigCat or PostHog manage flags
that live in *their* cloud. Flag Matrix is for the other half of the world:
teams whose flags are plain code — a TypeScript file exporting an object.

## The flag file format

Any exported `const` object mapping flag keys to **environment → boolean**
maps works. Environments are auto-detected from the file itself:

```ts
export const featureFlags = {
  'dark mode':          { dev: true,  staging: true,  prod: false },
  'new search filters': { dev: false, staging: false, prod: false },
};
```

Zero-config for the common cases (`flags.ts`, `feature-flags.ts`,
`featureFlags.ts` exporting `featureFlags`). If your project names things
differently, don't touch settings by hand: click **Pick your flag file…**
in the Flag Matrix view (or run `Flag Matrix: Pick Flag File…` from the
palette), choose the file, confirm the exported const, and pick where the
configuration lives:

- **This PC only (recommended)** — stored in VS Code's local workspace
  storage, outside the repo. Nothing is written to `.vscode/settings.json`,
  nothing is committed or synced, and your teammates are not affected.
  Use `Flag Matrix: Clear Local Configuration` to remove it.
- **Workspace settings** — written to `.vscode/settings.json` so you can
  commit it and share the setup with everyone who opens the repo:

```jsonc
// .vscode/settings.json — your repo, your naming
// (usually written for you by "Pick your flag file…")
{
  "flagMatrix.flagFileGlob": "**/src/toggles.ts",
  "flagMatrix.constantName": "MY_FLAGS"
}
```

Both can coexist: a local override takes precedence over workspace settings
for that folder, and the rest of the settings fall back to the workspace
file. Saving to workspace settings clears the matching local keys so the
shared values take effect.

A `keyof`-typed helper makes consumption typo-proof in the code base
(optional, but recommended — Flag Matrix detects both helpers and direct
object accesses):

```ts
export function isFeatureEnabled(flag: keyof typeof featureFlags, env: Environment): boolean
```

## Views

- **By Flag** — one row per flag with its environment summary (`dev ✓  staging ✓  prod ✗`),
  expandable to one checkbox per environment and an **Usages (N)** node listing
  every occurrence of the flag in the workspace (file · line, click to open).
  Click a flag to jump to its definition.
- **By Environment** — answers "what is enabled in prod?" at a glance, with
  per-environment counters and one checkbox per flag.
- **Problems** — keys used but never defined (likely typos, scoped to helper
  calls and direct object accesses so ordinary strings never spam the panel)
  and flags defined but never used (cleanup candidates). Findings also appear
  in the standard Problems panel.

Context menu on any flag: *Enable/Disable in all environments* (a single undo
step), *Go to definition*, *Copy flag key*.

### Filtering

Each view has its own **search** button in its title bar. Type part of a flag
name — matching is case-insensitive and partial — and the list filters live as
you type. Enter keeps the filter, Esc cancels, an empty query clears it. While
a filter is active the view shows `Filter: "…” · X of Y`, a clear (×) button
appears in the title bar, and clicking the “No flags match…” row clears it too.
The three views keep independent filters, so you can search something different
in each one.

### Grouping and collapsing

Flags that share the part before the first separator are grouped into
collapsible prefix folders in **By Flag** and **By Environment**. For example,
with the default separator `-`, these flags:

```ts
'tienda-carro':      { dev: true,  prod: false },
'tienda-escaparate': { dev: false, prod: false },
'tienda-chat':       { dev: true,  prod: true },
```

appear under a `tienda (3)` folder with `carro`, `escaparate` and `chat` as
children. A prefix becomes a folder only when at least two flags use it, so a
lone `foo-bar` stays flat. Change `flagMatrix.groupSeparator` to use another
separator (e.g. `/`, `.` or `::`), or set it to an empty string to disable
grouping.

Every view has a **Collapse All** button (`$(collapse-all)`) in its title bar
to close all groups/flags at once, mirroring the file explorer. Expansion state
is remembered during the session, so refreshes and toggles do not reopen what
you collapsed.

## How toggling works

The flag file is parsed with the real TypeScript parser (`ts.createSourceFile`);
the edit replaces exactly the `true`/`false` token via `vscode.WorkspaceEdit`.
Formatting, comments and order are untouched, and a single `Ctrl+Z` reverts it.

## Settings

| Setting | Default | Purpose |
|---|---|---|
| `flagMatrix.flagFileGlob` | `**/{flags,feature-flags,featureFlags}.ts` | Glob that locates the flag file |
| `flagMatrix.constantName` | `featureFlags` | Exported const that holds the flags |
| `flagMatrix.groupSeparator` | `-` | Separator for collapsible prefix groups (`tienda-carro` → `tienda`); empty disables grouping |
| `flagMatrix.environments` | `[]` (auto-detect) | Fixed environment names |
| `flagMatrix.helperFunctionNames` | `["isFeatureEnabled"]` | Helpers recognized in the typo diagnostic |
| `flagMatrix.usageInclude` | `**/*.{ts,tsx,js,jsx,mjs,cjs}` | Files scanned for usages |
| `flagMatrix.usageExclude` | `node_modules`, `dist`, `build`, `out`, `.git`, `coverage` | Never scanned |

Configuration is resolved per workspace folder with this precedence:
local configuration saved from the setup wizard (this PC only) → workspace
settings (`.vscode/settings.json`) → user settings → defaults.

## Development

```bash
npm install
npm run watch      # esbuild in watch mode
```

Then open the project in VS Code and press **F5** ("Run Extension"): a
development host opens the bundled `sample-workspace` — a tiny Vite store
demo ("Mi Tienda") with a flag file, a typed helper, healthy usages, one
typo and one abandoned flag, so you can watch toggles hot-reload a real UI.

```bash
npm run typecheck
npm run package     # production bundle → dist/extension.js
npm run vsix        # package → .vsix
```

## Packaging notes

- `typescript` is an **external, lazy** dependency: it is not bundled and is
  only `require`d when a flag file is actually parsed, so activation in
  workspaces without flags costs nothing. The `.vsix` ships a trimmed
  TypeScript compiler (~1.6 MB compressed) — see the roadmap for a lighter
  parser.
- Publishing is automated: CI typechecks and builds on every push, and a
  `v*` tag publishes to the Marketplace via **Trusted Publishing (OIDC)** —
  no PAT secret stored anywhere — attaching the `.vsix` to the GitHub
  Release.

## Roadmap

- More detector shapes: JSON/YAML flag files, plain boolean maps
- CodeLens over flag definitions; "new flag" command
- Localization (`package.nls.*.json`)
- Lighter on-demand parser to drop the `typescript` dependency

## License

[MIT](LICENSE) — free to use, modify and redistribute, attribution required.
