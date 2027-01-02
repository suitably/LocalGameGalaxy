# AGENTS.md — operating rules for agents in LocalGameGalaxy

`suitably/LocalGameGalaxy` (product **Nexumia**): offline-first React 19 / Vite PWA, local party games (catalogue: `src/lib/catalog/entries.ts`), optional Hono companion server (`server/`), signaling tracker (`signaling/`). Read by Copilot and Claude Code too (`.github/copilot-instructions.md` and `CLAUDE.md` point here).

Knowledge base: [`docs/`](docs/index.md) (Open Knowledge Format v0.2).

`listener/` is the room listener (Go, ADR-0014 path A; `go test ./...` in that directory, CI job `listener.yml`), see [`listener/README.md`](listener/README.md).

`desktop/` is the host app for Windows, macOS and Linux computers (Go, [ADR-0018](docs/adr/0018-desktop-host-app.md) proposed; `go test ./...` in that directory, CI job `desktop-app.yml`), see [`desktop/README.md`](desktop/README.md).

`linux/` is a separate Python/GTK app (Ludus, the host app for Phosh phones) with its own rules in [`linux/AGENTS.md`](linux/AGENTS.md); the rules below are for the web app and servers.

## 1. Before you act

1. For changes, read **only** your area's doc from [`docs/index.md`](docs/index.md). For a game, grep its row in [`docs/tech/game-catalog.md`](docs/tech/game-catalog.md) (`grep -n -i "<game>" docs/tech/game-catalog.md` returns its line from every table) instead of reading the file. Questions and trivial fixes need no doc reading.
2. Before changing behaviour, grep [`docs/open-questions.md`](docs/open-questions.md) for your topic (known contradictions, pending maintainer decisions). Never silently "fix" an item marked _(user)_.
3. **Verify, don't trust.** Every doc carries `verified.at`. Code wins; if doc and code disagree, fix the doc in the same change or add an open question. Quick checks: §10.
4. Read the target file and its neighbouring tests before editing. Check open PRs for overlapping work (§10).

## 2. Environment and workflow

- Node **24** (`.nvmrc`, `engines`). Three npm packages with own lockfiles: root, `server/`, `signaling/` — `npm ci` in the one you touch.
- GitHub is primary; `main` is protected (PR required; required checks "Deterministic Prechecks (no install)" and "CI Quality Gate (Aggregator)"). GitLab (`gitlab` remote) mirrors it and runs the same `npm run ci:gates`.
- Branches `feature/…`, `bugfix/…`, `docs/…`, `refactor/…`, `chore/…`; Conventional Commits ([CONTRIBUTING.md](CONTRIBUTING.md)). PR title prefix `chore|refactor|style|test|docs|perf:` bypasses the doc-sync gate.
- One PR per feature: open it as soon as the feature passes the gates. Merge (or enable auto-merge) only when the maintainer allows it for that PR.
- Husky runs gates on commit and push. Never bypass with `--no-verify`.
- Changelog: add a fragment `changelog.d/<slug>.<added|changed|fixed|removed|…>.md`, starting with an `en:` and a `de:` line for users when they notice the change (shown in the app), never edit `CHANGELOG.md`; releases are cut by the release PR (`changelog-release.yml`) — [`changelog.d/README.md`](changelog.d/README.md).
- Never edit generated or local-only paths: `dist/`, `dev-dist/`, `server/dist/`, `node_modules/`, `android/app/build/`, `android/local.properties`, `server/music/`.
- **Secrets — never read, print or commit:** any `config.json` (server token, USDB password, GitHub token), `.env*`, keystores (`*.jks`, `*.keystore`, `*.p12`), `android/app/release.jks`. Use `server/config.example.json` for examples. Claude Code: these reads (plus generated folders) are blocked in `.claude/settings.json`.

## 3. Scope control and incremental delivery

- **Small slices.** Never implement several layers at once (storage + sync + logic + multi-screen UI). Order: (1) domain logic and types — pure functions + tests in `logic/`; (2) state and integration — `use<Feature>State.ts` hooks; (3) UI — components under 250 lines.
- **Reuse audit first.** Search `src/modules/`, `src/components/`, `src/lib/`, `src/hooks/` (catalog: §5). Extend what exists; never build a second implementation of a concept (player rosters, sync, dice, dialogs, latency calibration, song download).
- **Verification:** run §8 after code changes, not during research or planning.

## 4. Code rules

Full rule set and what enforces each rule: [`docs/tech/coding-conventions.md`](docs/tech/coding-conventions.md). Essentials:

- **No cross-game imports** (`src/games/<A>` → `src/games/<B>`). Shared code goes to `src/modules/`, `src/components/` or `src/lib/`. _(check:architecture fails)_
- **Shared code never imports `src/games/**`** (components, lib, modules, hooks, context, features, `main.tsx`). Exception: the catalogue `src/lib/catalog/entries.ts`; no baseline, any occurrence fails. _(check:architecture fails)_
- **Layer order:** `lib`, `hooks`, `types` → `modules` → `components`, `context` → `features` → `games`; a lower layer never imports a higher one (exceptions: the catalogue `src/lib/catalog/entries.ts`; every layer may import the header context cores and the leaf UI primitives `ConfirmDialog`, `DialogTitleBar`, `EmptyState`, `LoadingState` of `src/components/common`, which themselves import only react, MUI, react-i18next, `src/lib` and each other). _(check:architecture fails)_
- **Modules via their entry point:** import `src/modules/<m>` (its `index.ts`) or a sub-entry declared in `scripts/lib/layer-rules.mjs`, never an internal file. _(check:architecture fails)_
- **Storage only via `src/lib/storage.ts`** (`storage`, `sessionStorageSafe`), keys registered in `STORAGE_KEYS` / `STORAGE_PREFIXES`. Never `localStorage.` / `sessionStorage.` directly. _(check:architecture fails on raw access; unregistered key strings are not checked)_
- **Companion server** (`server/src`): only `core/app.ts` and `core/pluginLoader.ts` import plugins; a plugin imports another one only through `plugins/<plugin>/api.ts`; types count. _(check:architecture fails when a file's count in `scripts/server-boundary-baselines.json` rises)_
- **No import cycles** in `src` and `server/src` (value imports; `import type` is fine). Move the shared part into a leaf file both sides import. _(check:architecture fails)_
- **No native dialogs** (`confirm`, `prompt`, `alert`). Use [`ConfirmDialog`](src/components/common/ConfirmDialog.tsx) or MUI `<Dialog>`. _(ESLint + check:architecture fail)_
- **Component budget:** new `.tsx` files ≤ 250 lines (orchestrators ideally < 160); no legacy exceptions. Split into a `use<Feature>State.ts` hook, focused sub-components and a co-located `types.ts`. _(check:budget fails)_
- **Game logic** pure, in `logic/*.ts`, with Vitest tests; components hold no game rules.
- **Discriminated unions**, not contradictory boolean flags.
- **No `any`** in new or changed code — generics, interfaces or `unknown` with guards. _(ESLint warning; `check:lint-budget` fails if a file gains warnings)_
- **No inline `BroadcastChannel`** in games — use `useMultiChannelSync()`. _(review only)_
- **Toasts via `useNotify()`** (`src/hooks/notifyContextCore.ts`, callable from every layer), never an own `<Snackbar>`. A notice that stays until answered is not a toast ([`NoticeShell`](src/components/common/NoticeShell.tsx)). _(review only)_
- **No hardcoded UI strings** (§6).
- **Header:** integrate with `GlobalHeader` via `TitleContext` / `HeaderLayoutContext` (`usePageTitle`, `useHeaderLayout`); `LayoutContext` is the backward-compatible composite. No second top bar, no floating hub-exit buttons, no in-body back buttons: back/exit is the header arrow (`useHeaderLayout().setHomeAction`). A running game never hides the header; the only exception is Melodiq Notes immersive mode (`src/games/melodiq-notes/stage/useImmersive.ts`). _(check:architecture fails on `AppBar` imports in `src/games`, on `setHeaderHidden(` outside its allowlist, and when a file gains back-arrow icon imports (`scripts/back-icon-baselines.json`; dialog pager arrows need a baseline entry) ; any unnamed `IconButton`, unnamed `Select` or `vh` size fails, no baseline)_
- **CSS:** theme tokens (no hard-coded hex, non-black `rgb()`/`rgba()` or `hsl()` in `.tsx`; per-file count ratchet in `scripts/hardcoded-color-baselines.json`, _check:architecture fails when a count rises_), Grid/Flexbox, `100dvh` (never a `vh` size; fails on any occurrence); breakpoint questions via `useIsPhone()` / `useIsDesktop()` from `src/hooks/useBreakpoint.ts`, no raw `useMediaQuery(` (per-file ratchet `scripts/media-query-baselines.json`, _check:architecture fails when a count rises_); no `borderRadius` on a `Button` or `ToggleButton` (the theme rounds them; fails on any occurrence but the Sudoku keys). Visual system (colors, type, spacing, components): [`DESIGN.md`](DESIGN.md).
- **Never commit media** under `server/music/` (songs, stems). _(check:architecture fails)_
- **No copy-paste** blocks; `jscpd` fails above 2.5 % duplication (clones from 12 lines). _(check:duplicates)_

## 5. Reuse catalog

Before building anything shared (player rosters, sync, dice, dialogs, header actions, storage, push, WebRTC, wake lock), check [`docs/tech/architecture.md` §3.2](docs/tech/architecture.md#32-shared-modules-srcmodules). Extend what is listed; never build a second implementation.

## 6. i18n

- All user-facing text via `t('key')`, always in **both** `de` and `en`.
- One place for strings: `public/locales/{de,en}/translation.json`, for the app shell and every game (ADR-0011 item 8). No per-game bundles. _(check:hygiene fails on a key missing in one language and on `addResourceBundle(` in `src`)_ Details: [`docs/tech/i18n-strategy.md`](docs/tech/i18n-strategy.md).

## 7. Capacitor (Android) UI

Safe areas, touch CSS, theme rules: [`docs/tech/styling.md`](docs/tech/styling.md). Back button: `App.addListener('backButton', …)` — close modals / navigate before exiting. Web changes that must reach the app: `npm run build && npx cap sync android`.

## 8. Verification

Run **after code changes**, before calling a task done. Never during research or planning.

```bash
npm run check:architecture:diff # boundaries on changed files (fails on new violations)
npm run check:budget            # 250-line budget + legacy ratchet
npm run check:duplicates        # jscpd
npm run check:docs              # doc-sync gate: core changes in src/games|modules|lib need a changelog.d fragment/docs/tech/AGENTS/README/locales
npm run check:changelog         # validates changelog.d/ and docs/log.d/ fragments
npm run lint                    # ESLint, 0 errors
npm run check:lint-budget       # per-file warning ratchet (lower baselines with -- --update)
npm run check:deadcode          # knip dead-code ratchet (CI only; lower baselines with -- --update)
npm run check:stable-build      # two builds differ only in index.html, sw.js and the What's New texts (CI job build)
npm run check:precache-size     # what every first visit downloads stays under its limit; needs a build (CI job build)
npm run test:coverage && npm run check:coverage  # line-coverage ratchet for logic/, src/lib and src/modules (CI job, not a hook)
npm test                        # Vitest
npm run build                   # tsc -b && vite build
npm run quality-gates           # hygiene + architecture:diff + budget + duplicates + lint + lint-budget + test
cd server && npm run build && npm test   # when server/ changed (tests run against dist/)
```

Hooks: pre-commit = `lint-staged` + `check:hygiene` + `check:architecture:diff`; pre-push = `check:budget` + `check:duplicates` + `check:lint-budget` + `check:changelog` + `npm test`.

## 9. Keeping the knowledge bundle correct (OKF v0.2)

Before editing `docs/`, read [`docs/workflows/knowledge-base-maintenance.md`](docs/workflows/knowledge-base-maintenance.md) (front matter, links, lifecycle). Non-negotiables:

- Code wins over docs. Name only files and symbols confirmed with `grep`; mark guesses `**Unverified:**`.
- One topic, one home — link, don't copy.
- Architecture, data model, storage key, sync message, server route or game changes → update the owning doc in the same PR.
- Every change to `docs/` → a fragment `docs/log.d/YYYY-MM-DD-<slug>.md` (one `## YYYY-MM-DD — summary (agent)` entry, never edit [`docs/log.md`](docs/log.md) directly; format in the maintenance doc §3). Unresolvable contradiction → [`docs/open-questions.md`](docs/open-questions.md).
- Docs in **English**.

## 10. Quick facts (read-only)

```sh
grep -n "^  [a-zA-Z]*,$" src/lib/catalog/entries.ts         # catalogue order (ADR-0011)
grep -rn "topicPrefix:" src                               # MQTT topic prefixes
grep -rn -E "new Dexie\(|DB_NAME =|super\('" src/games    # IndexedDB databases
sed -n '/STORAGE_KEYS = {/,/} as const/p' src/lib/storageKeys.ts
node scripts/check-architecture.mjs                       # full boundary report (no changes)
# open work — `gh api` (REST) works in every session; cloud sessions refuse `gh pr` / `gh issue`
gh api 'repos/suitably/LocalGameGalaxy/pulls?state=open&per_page=100' --jq '.[]|"\(.number) \(.head.ref) \(.title)"'
gh api 'repos/suitably/LocalGameGalaxy/issues?state=open&per_page=100' --jq '.[]|select(.pull_request|not)|"\(.number) \(.title) [\([.labels[].name]|join(","))]"'
```
