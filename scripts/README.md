# Utility & Development Scripts [ID: SCRIPTS-INDEX]

This directory contains utility scripts, development aids, and background processes for the LocalGameGalaxy project.

---

## 1. Process Runners

### `start-tracker.js`

Starts a local BitTorrent-based WebRTC signaling tracker on port 8000. Used for offline/local-network peer-to-peer discovery between mobile clients and the TV host.

- **Execution**:
  ```bash
  node scripts/start-tracker.js
  ```

---

## 2. Quality Gates & Architecture Audits

### `check-architecture.mjs`

Enforces game boundary isolation, zero cross-game imports, no imports from `src/games` in shared code (no exceptions), the layer order and module entry points (rules 14-15: logic in `scripts/lib/layer-rules.mjs`, import extraction in `scripts/lib/import-specifiers.mjs`), and prohibits raw `localStorage` or blocking `window.confirm`, and ratchets hard-coded colours in `src/**/*.tsx` per file via `hardcoded-color-baselines.json` (`--update-colors` lowers it), plus a hard ban on `vh` sizes (use `dvh`) and hard bans on unnamed `IconButton`s, on dropdowns without a name (`scripts/lib/select-names.mjs`) and on buttons with a `borderRadius` of their own (`scripts/lib/button-shape.mjs`, which names the keypad exempt from it). Further baselines: `media-query-baselines.json` (raw `useMediaQuery(`) and `back-icon-baselines.json` (back-arrow icons) and `server-boundary-baselines.json` (imports across a boundary of `server/src`, rule 19, `scripts/lib/server-boundaries.mjs`); `--update-ratchets` lowers them. `npm run check:architecture` scans everything; `check:architecture:strict` passes `--strict` (exit 1 on any violation).

- **Execution**:
  ```bash
  npm run check:architecture:diff
  ```

### `check-component-budget.js`

Enforces maximum 250 lines per component with no baseline: any larger file fails.

- **Execution**:
  ```bash
  npm run check:budget
  ```

### `check-docs-sync.mjs`

Validates that architectural changes are synced with documentation and i18n files.

- **Execution**:
  ```bash
  npm run check:docs
  ```

### `check-repo-hygiene.mjs`

Install-free prechecks: stray artifacts and keystores in git, conflict markers, JSON syntax, translation key parity, secrets, workflow rules and the push relay's copy of the Web Push file. First CI job.

- **Execution**:
  ```bash
  npm run check:hygiene
  ```

### `check-lint-budget.mjs`

Per-file ESLint ratchets: warnings (`lint-warning-baselines.json`) and the lines of files over the `max-lines` limit (`line-count-baselines.json`). Lower both with `-- --update` ([coding-conventions](../docs/tech/coding-conventions.md#eslint-warning-budget)).

- **Execution**:
  ```bash
  npm run check:lint-budget
  ```

### `check-stable-build.mjs`

Builds the app twice, as two commits with different What's New texts would, and fails when a file changes that should not: every user would download it again after each deploy ([deployment](../docs/tech/deployment.md), #2593). CI job `build`; takes about 15 seconds.

- **Execution**:
  ```bash
  npm run check:stable-build
  ```

### `check-precache-size.mjs`

Adds up the files the service worker of `dist/` downloads on the first visit and fails above the limit in the script, naming the largest ([deployment](../docs/tech/deployment.md), #2597). CI job `build`; needs a build.

- **Execution**:
  ```bash
  npm run build && npm run check:precache-size
  ```

### `check-deadcode.mjs`

knip dead-code ratchet; baseline `deadcode-baselines.json`. Lower it with `-- --update` ([pipeline quality gates](../docs/tech/pipeline-quality-gates.md#dead-code)).

- **Execution**:
  ```bash
  npm run check:deadcode
  ```

### `check-coverage.mjs`

Line-coverage ratchet for `src/**/logic/`, `src/lib/` and `src/modules/`; baseline `coverage-baselines.json`. `-- --update` rewrites it from the last coverage run.

- **Execution**:
  ```bash
  npm run test:coverage && npm run check:coverage
  ```

### `check-licences.mjs`

Licence allow-list for the production dependencies of root, `server/` and `signaling/`, read from the lockfiles ([dependencies](../docs/tech/dependencies.md)). `--notice <dir> --out <file>` writes the third-party licence file.

- **Execution**:
  ```bash
  npm run check:licences
  ```

### `tts-compat/`

Dev-only Tabletop Simulator compatibility harness (#682): tier per Workshop mod, converted/degraded/dropped objects, Lua API calls. Details: [tts-compat/README.md](tts-compat/README.md).

- **Execution**:
  ```bash
  node scripts/tts-compat/run.mjs --fixture
  npm run test:tts-compat     # tests of the harness
  ```

---

### `changelog.mjs`

Changelog and docs-log fragments (#593): `check`, `next-version`, `collect`, `collect-log`, `bump`, `release`, `notes`, `verify`. Pure logic in `lib/changelog.mjs` (tests: `lib/changelog.test.mjs`; `npm run test:scripts` runs the tests in `lib/` and `pipeline/`). Formats: [changelog.d/README.md](../changelog.d/README.md), [knowledge-base-maintenance.md §3](../docs/workflows/knowledge-base-maintenance.md#3-lifecycle).

- **Execution**:
  ```bash
  npm run check:changelog
  npm run changelog -- next-version --bump auto
  ```

### `macos-arm64.mjs`

Release files for macOS arm64, which come later than the rest of a release (#2297): `stand-in <tag>` (`release.yml`), `attach <tag> <dir>` and `retry` (`macos-arm64.yml`). Needs `gh` with `GH_TOKEN` and `GITHUB_REPOSITORY`, and changes releases. Pure logic in `lib/macos-arm64.mjs`. See [ci-cd-pipelines.md](../docs/workflows/ci-cd-pipelines.md#macos-arm64-files-macos-arm64yml).

### `check-audit.mjs`

Production dependency audit (root, `server/`, `signaling/`): fails on high/critical advisories not accepted in `audit-allowlist.json` (reason + expiry). Blocking in `release.yml`, advisory in `ci.yml`. See [ci-cd-pipelines.md](../docs/workflows/ci-cd-pipelines.md#supply-chain-provenance-sbom-dependency-audit).

- **Execution**:
  ```bash
  npm run check:security
  ```

---

### `token-usage.mjs`

Sums tokens and estimated list-price cost of a Claude Code session from its local transcript, split into main session and subagents. See [multi-agent workflow §7](../docs/workflows/multi-agent-token-strategy.md#7-measuring).

- **Execution**:
  ```bash
  npm run tokens              # newest session of this project
  npm run tokens -- --list    # all sessions
  npm run tokens -- <id> --json
  ```

---

## 3. Manual tools and browser runs

Four of the browser runs are part of the CI gates, the rest is manual.

### `e2e/`

Playwright runs. CI runs the smoke test, offline hosting, the security headers and the app update; multiplayer pairing and the room listener are manual. Scripts and requirements: [e2e/README.md](e2e/README.md).

- **Execution**:
  ```bash
  npm run e2e:multiplayer      # also e2e:smoke, e2e:csp, e2e:app-update, e2e:offline-host, e2e:room-listener
  ```

### `perf/tabletop-800-widgets.mjs`

Loads a tabletop with 800 widgets in the built app and measures frame times; see the header of the file for requirements.

- **Execution**:
  ```bash
  npm run perf:tabletop
  ```

### `a11y-audit.cjs`

axe-core (WCAG 2.x A/AA) over hub, settings and game start screens. Needs a running dev server and Playwright.

- **Execution**:
  ```bash
  node scripts/a11y-audit.cjs [--base http://localhost:5173] [--json out.json]
  ```

### `measure-touch-targets.cjs`

Lists interactive elements below the touch-target minimum ([DESIGN.md](../DESIGN.md)). Needs a running dev server and Playwright.

- **Execution**:
  ```bash
  node scripts/measure-touch-targets.cjs [--min 48] [--width 360]
  ```

### `align-eval.mjs`

Aligns a score with a recording outside the browser and prints the bar marks. Needs FFmpeg.

- **Execution**:
  ```bash
  node scripts/align-eval.mjs <score> <audio> [truth.marks.json]
  ```

### `build-wordle-words.mjs`

Regenerates the committed Wordle word lists in `src/games/wordle/data/` from Hunspell dictionaries.

- **Execution**:
  ```bash
  npm run build:wordle-words
  ```

### `sync-push-relay.mjs`

Writes `cloudflare/webPush.ts` into the generated part of `server/cloudflare-push-relay/webpush.ts`; the relay's own code below it stays. Run it after a change to the source; `check:hygiene` fails while the two differ.

- **Execution**:
  ```bash
  npm run sync:push-relay
  ```

### `generate-vapid-keys.mjs`

Prints a new Web Push key pair for the app's Cloudflare Worker. Run it on your own machine; never commit the values.

- **Execution**:
  ```bash
  node scripts/generate-vapid-keys.mjs
  ```

---

## 4. CI/CD Tooling

`pipeline/` holds the CI helpers (preview comment, Android and APK checks, smoke tests).

### `cleanup-cloudflare-previews.mjs`

Deletes Cloudflare preview deployments (used by `cleanup-preview.yml`); does nothing without `CLOUDFLARE_API_TOKEN` and `CLOUDFLARE_ACCOUNT_ID`.

- **Execution**:
  ```bash
  npm run cleanup:previews
  ```

### `scaffold-game.mjs`

Generator for a new game in the layout the existing games use, with its catalogue entry (ADR-0011).

```bash
node scripts/scaffold-game.mjs --id=battle-ship --title="Schiffe versenken" --title-en="Battleship" \
  [--description=… --description-en=…] [--area=party] [--modes=solo,pass_and_play] [--icon=Sailing] [--dry-run]
```

- Creates `src/games/<id>/`: `index.ts` (named export), `<Pascal>Game.tsx` (`usePageTitle` + `t()`), `hooks/use<Pascal>State.ts` (persisted through `storage` and a registered `STORAGE_KEYS` entry), `logic/types.ts`, `logic/<camel>Engine.ts`, `logic/<camel>Engine.test.ts` and `definition.tsx` (catalogue entry).
- Patches by text insertion: `src/lib/storageKeys.ts` (`<ID>_GAME_STATE`), `src/lib/catalog/entries.ts` (import and `ROUTE_GAMES` line) and `public/locales/{de,en}/translation.json` (`games.<id_with_underscores>.*`).
- `--icon` is a MUI icon base name (`@mui/icons-material/<Name>Rounded`); `--area` is an `AreaId`, `--modes` a comma list of catalogue `Mode`s (`party_room` is refused: it needs a `PartyGameType` and a room route, added by hand); `--dry-run` lists the files without writing. It aborts if an anchor in a patched file has moved.
- The generated `definition.tsx` has no `settings`, `appProvider` or `party` field; see [game-catalog](../docs/tech/game-catalog.md#adding-a-party-game) for adding them.
- Afterwards: replace the placeholder logic and UI, fix the `TODO` description, add the id to the hub list in `src/lib/catalog/catalog.test.ts`, add the game to [game-catalog](../docs/tech/game-catalog.md) and add a `changelog.d` fragment.
