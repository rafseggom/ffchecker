# Changelog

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
