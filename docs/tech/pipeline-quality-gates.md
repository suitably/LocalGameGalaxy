---
type: Reference
title: 'Pipeline quality gates and deterministic tools'
description: 'What each CI gate checks (lint, types, architecture, budget, duplication, coverage, dead code, docs sync, security) and how GitHub Actions and GitLab CI run them.'
tags: [ci, quality-gates, eslint, jscpd, knip, coverage]
status: stable
generated:
  at: 2026-12-25T12:00:00+00:00
  by: claude-code
verified:
  by: claude-code
  at: 2026-12-25T00:00:00Z
  method: 'read against package.json (ci:gates, lint-staged), .github/workflows/{ci,release}.yml, .gitlab-ci.yml, tsconfig.app.json'
sources:
  - 'package.json'
  - '.github/workflows/ci.yml'
  - '.gitlab-ci.yml'
---

# Pipeline Quality Gates & Deterministic Tools Analysis

This document outlines the deterministic tools and quality gates implemented in the CI/CD pipelines (both GitHub Actions and GitLab CI) to ensure code quality, prevent architecture degradation, enforce documentation, and maintain security.

## 1. Deterministic Tools & Best Practices

The following deterministic tools have been evaluated and integrated into our pipelines. They represent industry best practices for automated quality assurance in modern web applications.

### Code Quality & Types

- **ESLint (`npm run lint`)**: Enforces code style, prevents common errors, and ensures React best practices are followed. Errors fail the lint step; warnings are held by a per-file ratchet (`npm run check:lint-budget`, see [coding-conventions](coding-conventions.md#eslint-warning-budget)) so they can only decrease, and a file over the `max-lines` limit cannot grow.
- **TypeScript Compiler (`tsc -b`)**: Provides strict static typing (`strict: true` in `tsconfig.app.json`, which includes `noImplicitAny` — explicit `any` is still allowed by the compiler and only warned by ESLint), preventing runtime type errors and ensuring contract compliance between modules.
- **Prettier (`npm run check:format`)**: The pre-commit hook (`lint-staged`) formats staged files. `prettier --check` over `src`, `server/src`, `server/test`, `signaling/src` and `scripts` fails the CI `lint` job and `ci:gates` on an unformatted file; `npx prettier --write <file>` fixes it. JSON is excluded (`.prettierignore`).

### Architecture & Spaghetti Code Prevention

To prevent "spaghetti code" and enforce our Anti-God-Component Architecture, we utilize custom scripts:

- **Architecture Check (`check-architecture.mjs`)**: Enforces strict boundary rules. It explicitly prevents cross-game imports (e.g., `src/games/wordle` importing from `src/games/sudoku`). This guarantees that each module remains isolated and decoupled. It also enforces the layer order (rule 14) and that modules are imported through their `index.ts` or a declared sub-entry (rule 15), see `scripts/lib/layer-rules.mjs`. Rules 13-15 have no baseline: any occurrence fails. In the companion server it keeps the core free of plugin imports and plugins out of each other's internals (rule 19, `scripts/lib/server-boundaries.mjs`, per-file baseline `scripts/server-boundary-baselines.json`).
- **Component Budget Check (`check-component-budget.js`)**: Enforces the Anti-God-Component rule by strictly rejecting any React component (`.tsx`) that exceeds 250 lines of code. This forces developers to decompose complex logic into smaller sub-components and custom hooks (`useFeatureLogic`), maintaining readability and testability.

### Code Reusability & Duplication Prevention

- **jscpd (`npm run check:duplicates`)**: A deterministic copy-paste detector. It scans the codebase for duplicated blocks of code. If a developer attempts to copy-paste logic instead of extracting it into a shared module (`src/modules/`), the pipeline will fail. This actively encourages the reuse of existing elements.

### Test Coverage

- **Coverage ratchet (`npm run test:coverage && npm run check:coverage`)**: Measures v8 line coverage and holds every `.ts` file in `src/lib/`, `src/modules/` and the `logic/` folders at its baseline in `scripts/coverage-baselines.json` (max drop 2 points; new files of 30+ lines need 60 %). Coverage is about 2.4x slower than a plain Vitest run (#850), so in GitHub Actions the job `test` runs the unit tests with coverage in three shards at the same time, and the job "Coverage Ratchet" merges their reports (`--merge-reports`) and compares; both are required (#2611). GitLab's `npm run ci:gates` runs it unsharded in place of the plain `npm test`. Details: [testing-guide](testing-guide.md#running-frontend-tests).

### Browser Smoke Test

- **`npm run build && npm run e2e:smoke`** (`scripts/e2e/smoke.mjs`): serves `dist/` and checks in Chromium that the hub shows its tiles, a local game takes a move, `/.well-known/security.txt` is served and has not expired, and the local game and a game never opened before load offline from the service worker, and the rules text of an imported game file stays inside its dialog (`importedRules.mjs`, #2193), and the button that adds a game folder holds its text at phone and desktop size in both languages, with the tunnel chip above it inside its card, also at 150 % text size and every path in the lists of game and song folders readable to its end beside its delete button (`gameFolders.mjs`, #2310, #2315, #2318), and a keyboard player keeps the focus after a roll and a start and never has it behind the Start bar (`keyboardFocus.mjs`, #2212), and the scores of four darts players are above the number pad at 360 x 640 and 390 x 664, also in extra large text (`dartsScores.mjs`, #2277), and the boards of Sudoku and Word Guess are large and fit with their controls in laptop windows and keep their size on phones (`boardSize.mjs`, #2276), and the line that says what to do is whole in all eight card games at 360 x 720, also in extra large text (`cardTable.mjs`, #2530), and an emulated contrast theme shows what is chosen in settings, hub and Sudoku, the crossed numbers of Color Rows, and sliders, primary buttons, profile colours, held dice, the rows and sheet previews of Color Rows, game icons, the wordmark of the hub, seat colours and hand cards (`forcedColors.mjs`, #2279, #2328, #2335), and the CSS `color-scheme` follows the colour mode before the app starts, while it runs, on a TV view and in print (`colorScheme.mjs`, #2278), and the score sheet of Five Dice is complete in a PDF for A4 and Letter, also with eight players and from a low window (`printSheet.mjs`, #2280), and the buttons of Word Guess, Color Rows, Dice Grid and a card game are written in the fonts of the app (`gameFonts.mjs`, #2367), and the Start bar of six setup screens has its shadow exactly while content is behind it (`startBarShadow.mjs`, #2382), and the QR scanner library is loaded for a scan, not with the hub and the games, and works offline (`scannerOnDemand.mjs`, #2594). The GitHub job "Browser Smoke Test (built app)" also runs `e2e:offline-host`, `e2e:csp` (every page and feature under the headers of `public/_headers`) and `e2e:app-update` (an open app takes a new build). It is required and runs before the deploy (#2611). Scripts: [`scripts/e2e/README.md`](../../scripts/e2e/README.md).

### Dead Code

- **knip ratchet (`npm run check:deadcode`)**: Runs `knip --reporter json` (config: `knip.json`; workspaces root, `server`, `signaling`) and holds every `<category>:<file>` count (unused files, exports, types, duplicate exports, dependencies, unlisted dependencies) at its baseline in `scripts/deadcode-baselines.json`. A count above its baseline or a new file/category fails; a lower count passes with a warning, and `npm run check:deadcode -- --update` lowers the baseline (never raises it). Logic: `scripts/lib/deadcode-ratchet.mjs`. `playwright`, `esbuild`, `ws` (installed ad hoc by e2e/perf/test scripts), the `dictionary-*` packages (loaded by name in `build-wordle-words.mjs`) system binaries and `@yao-pkg/pkg` in `server` (only used as the `pkg` CLI in `server/package.json` scripts; knip reports it only when `server/node_modules` is missing, as in the GitHub job that installs the root package only) are ignored in `knip.json`, so the result is the same with and without `server/` and `signaling/` installs. In GitHub Actions it is the separate job "Dead Code Ratchet (knip)", not in `ci-ok` `needs` until it has proven free of false positives (#841); GitLab's `npm run ci:gates` runs it. Not part of the pre-commit hook. Set `KNIP_BIN="npx --yes knip@<version>"` to run it without a local knip install.

### Documentation Enforcement

- **Doc-Sync Check (`check-docs-sync.mjs`)**: This script acts as a guardrail. If core logic (in `src/games/`, `src/modules/`, or `src/lib/`) is modified, the script verifies that corresponding documentation (a `changelog.d/` fragment or `CHANGELOG.md`, `docs/tech/`, `AGENTS.md`) or translations (`public/locales/`) have been updated in the same PR. This ensures that documentation never falls behind the actual code implementation.

### Security

- **NPM Audit (`npm run check:security`)**: Checks dependencies for known vulnerabilities. Advisory in the GitHub CI workflow, blocking in `release.yml`; `ci:gates` (GitLab) does not run it.
- **GitLab SAST & Secret Detection**: In the GitLab pipeline, native templates are included for Static Application Security Testing (SAST) to detect common vulnerabilities in the code, and Secret Detection to ensure API keys, tokens, or passwords are not accidentally committed.

## 2. Integration Strategy

`.github/workflows/ci.yml` runs on pushes to `main` and pull requests against it; `.gitlab-ci.yml` runs the deterministic gates through `npm run ci:gates`. The two differ where the sections above say so (npm audit, SAST and secret detection, required status of dead code, browser tests only on GitHub).

- **Fail-Fast**: The pipelines are designed to fail fast. If any of the deterministic checks fail (e.g., a component is 255 lines, or a duplicate code block is found), the merge is blocked.
- **Automated Review**: By offloading these checks to the pipeline, human reviewers can focus on business logic and architecture design rather than hunting for missing translations, line counts, or copy-paste errors.
