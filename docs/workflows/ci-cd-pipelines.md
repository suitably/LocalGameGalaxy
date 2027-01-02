---
type: Reference
title: 'CI/CD pipelines'
description: 'The GitHub Actions workflows (CI gate + Cloudflare deploy, preview cleanup, gated release, macOS arm64 files, changelog release PR and tag, push relay, Docker images), changelog fragments, the local Husky hooks, repository secrets, branch protection and the GitLab mirror.'
tags: [ci, cd, github-actions, gitlab, release, cloudflare, docker]
status: stable
generated:
  at: 2026-10-18T15:00:00+02:00
  by: claude-code
verified:
  by: claude-code
  at: 2026-10-27T00:00:00Z
  method: '#592/#593: read release.yml, docker-publish.yml, ci.yml, changelog-release.yml, scripts/changelog.mjs after the change; earlier: read .github/workflows/*.yml, .github/rulesets/main.json, .husky/*, .gitlab-ci.yml, .jscpd.json, scripts/check-*.mjs'
sources:
  - '.github/workflows/'
  - '.github/rulesets/main.json'
  - '.gitlab-ci.yml'
  - 'merged from: previous version of 2026-09-27'
---

# CI/CD Pipelines Architecture

This document serves as the Single Source of Truth (SSoT) for all continuous integration, automated deployment, and autonomous multi-agent pipelines in LocalGameGalaxy.

---

## 1. High-Level Pipelines Overview

The repository operates its GitHub Actions workflows in two tiers:

```mermaid
flowchart TD
    subgraph CI_Deploy["Tier 1: Validation & Web Deployment"]
        CI["CI Quality Gate & Cloudflare Deploy<br/>(ci.yml)"]
        CF_Relay["Cloudflare Push Relay Deploy<br/>(deploy-push-relay.yml)"]
    end

    subgraph Releases["Tier 2: Gated Release & Packaging"]
        Release["Consolidated Release Workflow<br/>(release.yml)"]
        DockerPublish["Docker Hub + GHCR Publishing<br/>(docker-publish.yml)"]
        ReleasePR["Changelog Release PR & Tag<br/>(changelog-release.yml)"]
    end

    CodePush["Git Push / PR to main"] --> CI
    RelayCode["Push to server/cloudflare-push-relay/**"] --> CF_Relay
    Daily["Daily / manual"] --> ReleasePR
    ReleasePR -->|"merged release PR: tag v*"| TagPush
    TagPush["Git Tag v*"] --> Release
    Release -.->|Reusable Workflow Call| DockerPublish
```

### Complete Pipeline Inventory

| Workflow File                                                                              | Pipeline Name                      | Trigger(s)                                                                                                                          | Target / Output                                                                                                                                                                                                                                                |
| :----------------------------------------------------------------------------------------- | :--------------------------------- | :---------------------------------------------------------------------------------------------------------------------------------- | :------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| [`.github/workflows/ci.yml`](../../.github/workflows/ci.yml)                               | **CI Quality Gate**                | `push` (main), `pull_request` (main)                                                                                                | 9 Quality Gates + Cloudflare Production / Preview Deploy                                                                                                                                                                                                       |
| [`.github/workflows/android.yml`](../../.github/workflows/android.yml)                     | **Android Build**                  | `push` (main), `pull_request` on `android/**`, `listener/**`, `package-lock.json`; `workflow_dispatch`                              | Debug and debug-signed release APK (R8) with the room listener, uploaded for device tests (#965); Java unit tests; `RoomListenerDeviceTest` on Android 14 and 17 emulators (#1144). Not a required check                                                       |
| [`.github/workflows/cleanup-preview.yml`](../../.github/workflows/cleanup-preview.yml)     | **Cleanup Cloudflare Preview**     | `pull_request` (`closed`), `workflow_dispatch`                                                                                      | Deletes obsolete preview branches & environments from Cloudflare                                                                                                                                                                                               |
| [`.github/workflows/release.yml`](../../.github/workflows/release.yml)                     | **Release (Consolidated & Gated)** | `push` tags (`v*`), `workflow_dispatch`                                                                                             | Gated draft release, signed Android APK, server binaries (Linux/Win/macOS), Docker publish, and auto-undraft                                                                                                                                                   |
| [`.github/workflows/changelog-release.yml`](../../.github/workflows/changelog-release.yml) | **Changelog Release PR & Tag**     | `schedule` (daily), `workflow_dispatch` (bump / version), `push` (main on `package.json`)                                           | Release PR `release/vX.Y.Z` from the fragments; tag `vX.Y.Z` after it is merged                                                                                                                                                                                |
| [`.github/workflows/deploy-push-relay.yml`](../../.github/workflows/deploy-push-relay.yml) | **Deploy Cloudflare Push Relay**   | `push` (main on `server/cloudflare-push-relay/**`), `workflow_dispatch`                                                             | Type-checks and tests the Web Push & ntfy relay worker (job `verify`), then deploys it to Cloudflare                                                                                                                                                           |
| [`.github/workflows/docker-publish.yml`](../../.github/workflows/docker-publish.yml)       | **Build and Push Docker Images**   | `push` (main on `server/**`, `listener/**`), `workflow_call`, `workflow_dispatch`                                                   | Multi-target build: `base` and `full` (with `audio-separator` + `whisper-timestamped`) as `nexumia/nexumia-server` (Docker Hub) and `ghcr.io/suitably/nexumia-server` (GHCR), plus `galaxy-signaling`; every pushed digest gets a build provenance attestation |
| [`.github/workflows/desktop-app.yml`](../../.github/workflows/desktop-app.yml)             | **Desktop host app**               | `push` (main) and `pull_request` on `desktop/**`, `listener/**`; `workflow_call` (release); `workflow_dispatch`                     | Go tests on Linux, Windows and macOS (Intel); four packages, each started with its self-test ([desktop-host-app §5](../tech/desktop-host-app.md#5-build-packages-ci))                                                                                          |
| [`.github/workflows/desktop-package.yml`](../../.github/workflows/desktop-package.yml)     | **Desktop package**                | `workflow_call` (`desktop-app.yml`, `macos-arm64.yml`)                                                                              | One package of the desktop host app, built and self-tested on its own system                                                                                                                                                                                   |
| [`.github/workflows/server-arm64.yml`](../../.github/workflows/server-arm64.yml)           | **Server archive for ARM64**       | `workflow_call` (`release.yml`, `macos-arm64.yml`)                                                                                  | One ARM64 server archive as workflow artifact                                                                                                                                                                                                                  |
| [`.github/workflows/macos-arm64.yml`](../../.github/workflows/macos-arm64.yml)             | **macOS arm64 files**              | `push` (main) on `desktop/**`, `listener/**`; `workflow_dispatch` (started by `release.yml` on the tag); `schedule` (every 2 hours) | The server archive and desktop package for Apple silicon, attached to the release when GitHub has a runner ([below](#macos-arm64-files-macos-arm64yml))                                                                                                        |

---

## 2. Pipeline Deep Dives

### 2.1 CI Quality Gate (`ci.yml`)

The primary defense line for code quality, architectural integrity, and automated frontend deployment.

#### Architecture & Stages

```mermaid
flowchart LR
    precheck["Job: precheck (no install)"] --> static["Job: static-analysis<br/>(arch, budget, duplicates, docs)"]
    precheck --> lint["Job: lint<br/>(eslint & advisory audit)"]
    precheck --> test["Job: test<br/>(vitest + coverage, 3 shards)"]
    test --> coverage["Job: coverage-ratchet<br/>(merge + compare)"]
    precheck --> build["Job: build<br/>(tsc + vite -> dist)"]
    precheck --> server["Job: server-validate<br/>(tsc & server tests)"]
    precheck --> signaling["Job: signaling-validate<br/>(tracker tests)"]

    build & server --> e2e["Job: e2e-smoke<br/>(built app in Chromium)"]

    static & lint & coverage & signaling & e2e --> ciok["Job: ci-ok<br/>(Aggregator Gate)"]
    build & ciok --> deploy["Job: deploy-cloudflare<br/>(Production / Preview)"]
```

#### Quality Gates Explained

1. **Architecture & Boundary Check (`check:architecture:diff` / `check:architecture`)**:
   - Enforces zero cross-game imports (`src/games/<A>` cannot import from `src/games/<B>`).
   - Forbids raw `localStorage` / `sessionStorage` (mandates `src/lib/storage.ts`).
   - Forbids native blocking dialogs (`window.confirm()`, `window.prompt()`, `alert()`).
   - Does **not** check `any` (that is the ESLint [warning budget](../tech/coding-conventions.md#eslint-warning-budget)) and does not check inline `BroadcastChannel`.
   - Also fails on tracked server media; warns (does not fail) on `.tsx` files over 250 non-comment lines (the limit `check:budget` enforces).
2. **Component Size Budget Gate (`check:budget`)**:
   - Enforces max 250 lines per `.tsx` component file.
   - No legacy baseline: any `.tsx` over 250 lines fails.
3. **Duplicate Code Scan (`check:duplicates`)**:
   - Uses `jscpd` with `.jscpd.json` configuration.
   - Fails when total duplication exceeds the 2.5 % threshold; clones are counted from 12 lines / 60 tokens (`minLines`, `minTokens`). Ignores tests, `server/`, `public/`, JSON.
4. **Documentation & Translation Sync Gate (`check:docs`)**:
   - Executed on PRs. If core logic in `src/games/`, `src/modules/`, or `src/lib/` is modified, the PR must also update at least one of: a changelog fragment `changelog.d/*.md` (or `CHANGELOG.md`), `docs/tech/`, `AGENTS.md`, `README.md`, or `public/locales/`.
   - Bypassed by `[skip docs]` / `[skip changelog]` in PR title or body, by the label `no-changelog` (read from `PR_LABELS` when the job runs; adding it later needs a re-run), by PR titles starting with `chore|refactor|style|test|docs|perf`, and for `fix:` PRs touching ≤ 3 core files / ≤ 50 lines.
5. **ESLint (`npm run lint`)**: Zero errors allowed. The same job runs the production dependency audit (`npm run check:security`) with `continue-on-error` — advisory on PRs, blocking only in `release.yml` ([Supply chain](#supply-chain-provenance-sbom-dependency-audit)).
6. **Vitest (`npm test`)**: All unit tests must pass.
7. **Coverage ratchet (`npm run test:coverage && npm run check:coverage`)**: in GitHub the three shards of the job `test` measure it, the job "Coverage Ratchet" merges and compares; required. GitLab `ci:gates` runs it instead of the plain `npm test` ([details](../tech/pipeline-quality-gates.md#test-coverage)).
8. **Production Build (`npm run build`)**: `tsc -b && vite build` verifies zero TypeScript compiler errors and produces production bundles. The same job then runs `npm run check:precache-size`, which fails when the first visit would download more than the limit ([deployment §2](../tech/deployment.md), #2597), and `npm run check:stable-build`: two more builds that differ only in the commit and the What's New texts must give the same scripts ([deployment §2](../tech/deployment.md), #2593).
9. **Browser tests (`e2e:smoke`, `e2e:offline-host`, `e2e:csp`, `e2e:app-update`)**: job `e2e-smoke` opens the build of the job `build` in Chromium; required, so a build that does not start in a browser is not deployed (#2611, [scripts](../../scripts/e2e/README.md)).

#### Cloudflare Deployment Step

- Runs after `build` and the `ci-ok` aggregator succeed, so after the browser tests too.
- Uses `cloudflare/wrangler-action` (pinned by SHA) with `CLOUDFLARE_API_TOKEN` and `CLOUDFLARE_ACCOUNT_ID`. The wrangler version is read from `tools/wrangler/package.json` (see [Runner and tool pinning](#runner-and-tool-pinning)).
- Pushes to `main` trigger a full production release.
- Pull requests deploy an isolated preview environment, and a bot comments on the PR with `https://${sanitized-branch}.nexumia.de/`.

#### Push relay deployment (`deploy-push-relay.yml`)

- Every wrangler command in `server/cloudflare-push-relay/` needs `--config wrangler.toml`. Without it wrangler takes the root `wrangler.jsonc`, the app's worker `nexumia`; from 2026-10-27 to 2026-12-25 every run failed that way (#2147). `scripts/lib/push-relay-deploy.test.mjs` checks the workflow, the relay's README and the commands the app shows.
- The command stands once in the workflow (`DEPLOY_COMMAND`). Job `verify` runs it with `--dry-run` and fails unless wrangler names the worker `galaxy-push-relay`; job `deploy` runs it for real and then asks the relay for `/health`.
- A warning "The relay has no VAPID keys" in the run means Web Push is off on the relay and only ntfy is delivered: `wrangler.toml` holds no key pair any more, so the worker needs the secrets `VAPID_PUBLIC_KEY` and `VAPID_PRIVATE_KEY` or a `PUSH_KV` binding ([relay README](../../server/cloudflare-push-relay/README.md)). The app itself does not depend on it: it sends Web Push through its own worker first ([sync-protocol §5](../tech/sync-protocol.md#5-web-push-and-ntfy)).

#### Missing secrets

In `suitably/LocalGameGalaxy` a missing `DOCKERHUB_USERNAME`/`DOCKERHUB_TOKEN` (`docker-publish.yml`), `CLOUDFLARE_API_TOKEN` (`deploy-push-relay.yml`) or `RELEASE_TOKEN` (`changelog-release.yml`, both jobs; the tag job only when the version changed) fails the run; forks skip with a notice (#590). A tag release without `ANDROID_KEYSTORE_BASE64` fails too.

#### Runner and tool pinning

- Every job runs on a concrete runner image: `ubuntu-24.04`, `ubuntu-24.04-arm`, `windows-2022` and `macos-15-intel`; `macos-15` (arm64) only in `macos-arm64.yml`, because GitHub often has none free (#2297; `scripts/lib/macos-arm64.test.mjs` keeps it so). No `*-latest` labels, so an image switch never silently changes Node, Java or system tools. Docker `latest` tags are unrelated and stay.
- `tools/wrangler/package.json` holds the exact wrangler version (with its lockfile, installed by nothing). `ci.yml` and `deploy-push-relay.yml` read it into `wranglerVersion`; Dependabot updates it (`/tools/wrangler` entry), and a bump redeploys the push relay.
- Actions are pinned by commit SHA (Dependabot keeps them current, in the workflows and in the composite action `.github/actions/setup`). This also holds for the push relay template `server/cloudflare-push-relay/.github/workflows/`, which users clone (own Dependabot entry and hygiene rule, #1487). Dependabot also proposes updates for the npm packages (root, `server/`, `signaling/`, `tools/wrangler`), the Python packages of the server image, the Go listener, Gradle (`android/`) and the Docker base images (Node majors follow `.nvmrc`); a Go bump must regenerate `linux/flatpak/listener-go-sources.json`.
- Dependabot skips semver-major updates of `eslint`, `@eslint/js`, `@mui/*` and `@types/node` (`ignore` in `.github/dependabot.yml`). A Capacitor major must move all `@capacitor/*` packages and `android/` together (#965).

---

### 2.2 Cloudflare Preview Cleanup (`cleanup-preview.yml`)

Cleans up preview environments and deployments in Cloudflare once a PR is closed/merged or when manually triggered.

- **Trigger**:
  - `pull_request`: `types: [closed]` (runs on merge or PR closure).
  - `workflow_dispatch`: Manual trigger with `delete_all` option to purge all historical preview deployments.
- **Actions**:
  - Executes `scripts/cleanup-cloudflare-previews.mjs`. The branch name never reaches a shell, and wrangler has the version of `tools/wrangler/package.json` (#1546).
  - Deletes Worker Previews (`/workers/workers/nexumia/previews/<branch>`) and legacy Pages deployments.
  - Updates the PR comment to indicate the preview environment has been cleaned up.

---

### 2.3 Consolidated & Gated Release Pipeline (`release.yml`)

Consolidates Android packaging, server binary creation, Docker publishing, and release draft lifecycle into a single atomic workflow triggered on version tags (`v*`) or manual `workflow_dispatch`.

```mermaid
flowchart LR
    gates["1. Quality Gates (Lint, Arch, Test, Build, Server)"] --> draft["2. Create Draft Release (gh release create --draft)"]
    draft --> apk["3a. Android APK (Signed / Debug Fallback)"]
    draft --> pkg["3b. Server Binaries (pkg: Linux, Win, macOS Intel)"]
    draft --> dkr["3c. Docker Images (workflow_call docker-publish)"]
    apk & pkg & dkr --> pub["4. Publish Release (gh release edit --draft=false)"]
    draft -.->|starts, does not wait| mac["macos-arm64.yml: attaches its files later"]
```

- **Which commit is built (#1477):** every job checks out the release tag. `gates` resolves it from the input `tag` or, when empty, from the ref of the run; it must look like `vX.Y.Z` and exist. The version check (`changelog.mjs verify`) runs for tag pushes and manual runs alike.
- **Manual run:** `gh workflow run release.yml --ref v1.2.3` (or "Use workflow from: v1.2.3" in the Actions tab). Starting from a branch with `-f tag=v1.2.3` also builds the tag, but provenance attestations then name the branch commit (the run warns), and the images get the version tags only, no `sha-` tag. A release build never moves `latest`, `base` or `full`.
- **Execution Flow**:
  1. **`gates`**: Runs the blocking production dependency audit (`npm run check:security`), hygiene, the dependency licence allow-list (`npm run check:licences`), scripts unit tests, component budget check, architecture check, ESLint, vitest frontend tests, production web build, and companion server tests. If any gate fails, no release artifacts are produced.
  2. **`create-release`**: Atomically creates a single GitHub Release in `--draft` mode with generated release notes.
  3. **Parallel artifact build**:
     - **Android APK (`build-android`)**: Compiles web bundle, runs `npx cap sync android` and `listener/build-android.sh` (room listener, #1144). If `ANDROID_KEYSTORE_BASE64` secret is configured, signs `nexumia.apk` with the production release keystore via `./gradlew assembleRelease`; without it the release is published without `nexumia.apk` (warning in the run): the job builds `nexumia-debug.apk` and keeps it as a workflow artifact, so no debug-signed APK is ever published (#590). Uploads the signed `nexumia.apk` to the draft release.
     - **Server Binaries (`build-server-binaries`)**: runs `npm run package` in `server/` and bundles Linux (`tar.gz`), Windows (`.zip`) and macOS (`tar.gz`) archives with the launchers from `server/release-scripts/`. Also ships `scripts/align_lyrics.py` and the room listener `nexumia-listener` (built with the runner's Go) per archive. Every archive also gets `LICENSE` and a generated `THIRD_PARTY_LICENSES.txt` (`node scripts/check-licences.mjs --notice server`, #594). (Broken between 2026-09-13 and PR #394, when `server/package.json` had no `package` script.)
     - **SBOMs (`sbom`)**: `anchore/sbom-action` writes one CycloneDX SBOM per lockfile (`nexumia-sbom.cdx.json`, `nexumia-server-sbom.cdx.json`, `nexumia-signaling-sbom.cdx.json`) and one for `listener/go.mod` (`nexumia-listener-sbom.cdx.json`), attests and attaches them.
     - **Desktop apps (`build-desktop-apps`, `publish-desktop-apps`)**: call `desktop-app.yml` with the server archives of the same run (artifacts `server-archives`, `server-archive-*`), then attest and attach `nexumia-host-*`. Unsigned ([desktop-host-app §6](../tech/desktop-host-app.md#6-signing)).
     - **Docker Publishing (`build-docker`)**: Calls the reusable `.github/workflows/docker-publish.yml` to build and push `base`, `full` and signaling images to Docker Hub and GHCR. The caller job grants `packages: write`, `id-token: write` and `attestations: write`, which a called workflow cannot raise on its own.
  4. **`publish-release`**: Once all parallel packaging jobs succeed, fills in the macOS arm64 files of the last earlier release if the new ones are not there yet ([below](#macos-arm64-files-macos-arm64yml)), then undrafts the release via `gh release edit "$TAG" --draft=false --latest`. `--latest` keeps `releases/latest/download/…` (setup wizard, `server/release-scripts/quick-install.*`) on the Nexumia release; after a Ludus release (`ludus-v*`) the job `keep-nexumia-latest` in `linux-flatpak.yml` hands "latest" back to the newest `v*` release. Releases never appear in half-baked or corrupted states.

#### macOS arm64 files (`macos-arm64.yml`)

GitHub cancels a job that gets no macOS arm64 runner within 15 minutes. `v1.6.0` stayed a draft because of that, and pull requests turned red (#2297). So nothing else waits for such a runner:

- **Start:** `release.yml` starts the workflow on the tag as soon as the draft exists. It builds `nexumia-server-macos-arm64.tar.gz`, then `nexumia-host-macos-arm64.dmg`, attests what it has and attaches it, to the draft or to the published release. It does not matter whether the Intel files are there yet (#2513): in `v1.7.0` the arm64 package was ready first and was thrown away.
- **Until then:** `node scripts/macos-arm64.mjs stand-in <tag>` copies the file of the last earlier release that has its own into the new release under the same name, so `releases/latest/download/…` (setup screen, `quick-install.sh`) never leads to a missing file. The release page shows it as "… (still from v1.5.0)"; that label also marks it as a stand-in. A file no earlier release has stays missing.
- **Again:** every two hours `macos-arm64.mjs retry` starts the workflow on the tag of the newest published release while a file is missing or a stand-in, unless a run is under way. A build that really fails is red and is started again as well; a fix reaches users with the next release. By hand: `gh workflow run macos-arm64.yml --ref v1.7.0`.
- **Swap:** the new file is uploaded under a temporary name and then renamed, so a broken upload keeps the old one.
- **Pull requests:** `desktop-app.yml` tests and packs macOS on Intel and compiles the app for arm64 there. The arm64 tests and self-test run after the merge (or by hand from a branch), so a fault that only shows on Apple silicon turns `main` red, not the pull request.

---

#### Supply chain (provenance, SBOM, dependency audit)

Added for #592. How users verify an artefact: [operations/verify-release-artifacts.md](../operations/verify-release-artifacts.md).

- **Build provenance:** `actions/attest-build-provenance` (pinned by SHA) attests every release asset before upload (`nexumia.apk`, all server archives, the SBOMs) and every pushed image digest in `docker-publish.yml`, once per registry (`index.docker.io/nexumia/…` and `ghcr.io/suitably/…`, `push-to-registry: true`). Attesting jobs get `id-token: write` and `attestations: write`; only those jobs.
- **GHCR:** `docker-publish.yml` logs in to `ghcr.io` with `GITHUB_TOKEN` (`packages: write`) and pushes the same tags as Docker Hub. A new GHCR package starts private; the maintainer makes `nexumia-server` and `galaxy-signaling` public once.
- **Go listener and images (#1486):** `listener.yml` runs `govulncheck` (pinned version, blocking). `docker-publish.yml` pushes every image with a BuildKit SBOM (`sbom: true`) and scans the base image with `anchore/scan-action` (high and above with a fix, advisory). The `full` image is not scanned, and the APK's Gradle dependencies are in no SBOM.
- **Dependency audit:** `scripts/check-audit.mjs` (`npm run check:security`) runs `npm audit --omit=dev --json` in the root, `server/` and `signaling/` and fails on high or critical advisories. Pure logic: `scripts/lib/audit.mjs` (tests in `scripts/lib/audit.test.mjs`). Blocking in the `release.yml` `gates` job (tag and manual runs), advisory in `ci.yml`. `--include-dev` adds the development dependencies, so the build tools that produce the release files (`@yao-pkg/pkg`, bundlers) are seen too; `ci.yml` runs that variant as a second advisory step (#1743).
- **Allow-list:** `scripts/audit-allowlist.json` → `advisories: [{ id, package?, reason, expires }]`. `id` is the GHSA id (or the npm advisory number), `package` narrows it, `reason` says why the risk is accepted, `expires` (`YYYY-MM-DD`) is the last day the entry counts. Expired entries block again and print a warning; entries that match nothing print a warning so they get removed. Add an entry only by maintainer decision, in its own PR.

### 2.6 Changelog Release PR & Tag (`changelog-release.yml`)

Added for #593. Replaces hand-cut releases; the pattern follows phosh-toolkit's weekly release PR.

**Fragments.** PRs never edit `CHANGELOG.md` or `docs/log.md`; they add `changelog.d/<slug>.<type>.md` ([format](../../changelog.d/README.md)) and `docs/log.d/YYYY-MM-DD-<slug>.md` ([format](knowledge-base-maintenance.md#3-lifecycle)). `npm run check:changelog` validates both in the CI `precheck` job and in `ci:gates`. Entries written under `## [Unreleased]` before #593 stay there and are folded into the next release section.

**What's New in the app (#1326).** A fragment may start with a line for users in each app language (`en:`, `de:`; [rules](../../changelog.d/README.md#the-line-for-users), enforced by `scripts/lib/whats-new.mjs`). `collect` / `release` writes them to `src/lib/whatsNew/releases.json` (newest first, at most 60 releases; a release without user lines gets no entry) and leaves them out of `CHANGELOG.md`. The app bundles that file: `takeUpdate()` in `src/lib/whatsNew/lastVersion.ts` decides on the hub whether to show the notice, `WhatsNewSheet` shows the list. Linux needs nothing of its own, because Ludus opens the hosted web app. Decisions: the user lines are written per language, because everything else in the app is, and a release list half in English would stand out; they are not in `public/locales`, because the release script writes them and they are no UI texts. A web build between two releases keeps the last release's version and adds a build number ([deployment §2](../tech/deployment.md)). So that the list does not lag behind the live site, the sheet starts with a section "Since version X.Y" with the user lines of the fragments that no release has collected yet (`unreleasedChanges` in `vite.config.ts`, `loadUnreleased()`, #2503). The notice on the hub still comes only with a release: with about 30 merges a day it would come at nearly every visit.

**Version rule.** `scripts/changelog.mjs next-version` takes the root `package.json` version and bumps by the largest fragment type: `added`, `changed`, `deprecated`, `removed` → minor; `fixed`, `security` → patch (hand-written `[Unreleased]` headings count the same way, `Refactored` as patch). Major only by hand. No fragments and no `[Unreleased]` entries → nothing to release.

**Daily, when a user notices something (#2503).** The daily run passes `--user-visible`: without a fragment that has lines for users there is no release pull request, and the other fragments wait for the next one that has. The bump still counts every fragment. The daily run also leaves everything alone while an open release pull request has commits not made by this workflow (a reviewer's fix, a merge of `main`), because the branch is written anew each time. A run by hand does neither: it releases any fragment and overwrites the branch.

**Jobs:**

1. **`release-pr`** (schedule daily 04:23 UTC, or `workflow_dispatch` with `bump` = `auto|patch|minor|major` and an optional exact `version` that overrides it): checks `RELEASE_TOKEN`, computes the version, runs `node scripts/changelog.mjs release <version>` (collect `changelog.d/` → `## [X.Y.Z] - date`, collect `docs/log.d/` → top of `docs/log.md`, delete the fragments, bump the root, `server/` and `signaling/` `package.json` and `package-lock.json` and `android/app/build.gradle` `versionName` / `versionCode` + 1), force-pushes `release/vX.Y.Z` and opens or updates the PR `chore(release): vX.Y.Z` with the changelog section as body. An open release PR for another version is closed as superseded. Server and signaling share the app version from then on.
   The same job also prepares a release of the Linux app Ludus, so that the server it bundles stays current: it writes the fragment `linux/changelog.d/nexumia-<version>.improvement.md` and runs phosh-toolkit's `release.py --root linux prepare` (same pinned commit as `linux-release.yml`). Merging the pull request therefore tags both `vX.Y.Z` and `ludus-v<version>` ([linux-host-app §7](../tech/linux-host-app.md)).
2. **`tag-release`** (push to `main` touching `package.json`): when the root version differs from the parent commit, `node scripts/changelog.mjs verify <version>` checks every version field and the changelog section, then pushes tag `vX.Y.Z` with `RELEASE_TOKEN` (a tag pushed with `GITHUB_TOKEN` starts no workflow). An existing tag is left alone.

**In `release.yml`:** `gates` runs `verify` on tag pushes, so a hand-pushed tag whose versions disagree fails before anything is built; `create-release` uses `node scripts/changelog.mjs notes <version> --max-bytes 120000` as the release text (GitHub rejects release bodies over 125000 characters and pull request bodies over 65536, so the release PR uses `--max-bytes 60000`; a cut text ends with a pointer to the `CHANGELOG.md` section) and falls back to `--generate-notes` (with a warning) for tags without a section.

**`RELEASE_TOKEN`:** fine-grained personal access token for this repository with **Contents** and **Pull requests** read/write, stored as an Actions secret. Without it both jobs fail with an error; a release can still be cut by running the commands locally and pushing the tag by hand.

**Linux app Flatpak modules** are kept current by `linux-update-check.yml` (weekly and by hand), which passes `RELEASE_TOKEN` to phosh-toolkit's `update-check.yml` ([linux-host-app §6](../tech/linux-host-app.md#module-updates)).

### 2.7 Local Git Hooks & Quality Gate Lifecycle

The project divides developer validation by cost into tiered stages to ensure rapid local iteration:

1. **Pre-Commit Hook (`.husky/pre-commit`)** (< 10 s):
   - Runs `npx lint-staged` with `eslint --fix` and `prettier --write` on staged files.
   - Runs deterministic repository prechecks (`npm run check:hygiene`).
   - Runs architectural boundary diff on staged/changed files (`npm run check:architecture:diff`).
2. **Pre-Push Hook (`.husky/pre-push`)** (< 2 min):
   - Runs component size budget check (`npm run check:budget`).
   - Runs code duplication scan (`npm run check:duplicates`).
   - Runs the per-file ESLint warning budget (`npm run check:lint-budget`).
   - Runs unit test suite (`npm test`).
3. **Local Suite Shortcut (`npm run quality-gates`)**:
   - Runs the full local test and lint suite (`check:hygiene && check:architecture:diff && check:budget && check:duplicates && lint && check:lint-budget && test`).
4. **CI Server Quality Gates (`ci.yml`)**:
   - Executes deterministic prechecks, full validation, companion server tests, and Cloudflare deployment on push/PR.

---

## 3. Jules Streaming Pipeline (removed)

Removed on 2026-10-21; see [archive/jules-pipeline-workflow.md](../archive/jules-pipeline-workflow.md).

---

## 4. Repository Secrets Reference

The following secrets are used across repository pipelines. Configure them under **GitHub Repository Settings $\rightarrow$ Secrets and variables $\rightarrow$ Actions**:

| Secret Name                 | Consumed By                                                            | Description                                                                                                       | Mandatory?                                 |
| :-------------------------- | :--------------------------------------------------------------------- | :---------------------------------------------------------------------------------------------------------------- | :----------------------------------------- |
| `CLOUDFLARE_API_TOKEN`      | `ci.yml`, `deploy-push-relay.yml`                                      | API token with Cloudflare Pages & Workers deployment permissions                                                  | Required for web preview/prod & push relay |
| `CLOUDFLARE_ACCOUNT_ID`     | `ci.yml`, `deploy-push-relay.yml`                                      | Cloudflare Account Identifier                                                                                     | Required for Cloudflare deployment         |
| `DOCKERHUB_USERNAME`        | `docker-publish.yml`                                                   | Docker Hub account username                                                                                       | Required for Docker Hub image publishing   |
| `DOCKERHUB_TOKEN`           | `docker-publish.yml`                                                   | Docker Hub personal access token                                                                                  | Required for Docker Hub image publishing   |
| `ANDROID_KEYSTORE_BASE64`   | `release.yml`                                                          | Base64-encoded release `.jks` Android signing keystore                                                            | Optional; without it no APK is released    |
| `ANDROID_KEYSTORE_PASSWORD` | `release.yml`                                                          | Keystore password for Android release signing                                                                     | Optional                                   |
| `ANDROID_KEY_ALIAS`         | `release.yml`                                                          | Key alias in Android keystore (defaults to `nexumia`)                                                             | Optional                                   |
| `ANDROID_KEY_PASSWORD`      | `release.yml`                                                          | Key password for Android release signing                                                                          | Optional                                   |
| `RELEASE_TOKEN`             | `changelog-release.yml`, `linux-release.yml`, `linux-update-check.yml` | Fine-grained token (contents + pull-requests write): pushes the release branch, opens the release PR, pushes tags | Required for the release PR flow (#593)    |
| `GITHUB_TOKEN`              | All workflows                                                          | Automatically provided; also pushes images to GHCR                                                                | Automatic                                  |

---

## 5. Branch Protection & Quality Gate Ruleset

The `main` branch is protected via a repository ruleset (`.github/rulesets/main.json`):

- **Pull Request Required**: Direct pushes to `main` are restricted; code enters through reviewed and tested PRs.
- **Required Status Checks**:
  1. `Deterministic Prechecks (no install)`: Repository hygiene, actionlint, i18n parity, test:scripts, `reuse lint` (`fsfe/reuse-action`) and `npm run check:licences` ([dependencies](../tech/dependencies.md)).
  2. `CI Quality Gate (Aggregator)`: Single immutable aggregator check verifying that every job but the informational `deadcode-ratchet` (#841) completed successfully; `scripts/lib/ci-gates.test.mjs` fails when a job is missing in its `needs`. `test` runs Vitest and `npm run test:tts-compat`.
- **Non-Fast-Forward Blocked**: Force pushes and branch deletions are disabled.

---

## 6. Slash Commands

None. The `/jules` command was removed on 2026-10-21.

---

## 7. GitLab CI & Repository Mirroring

The repository maintains an automated mirror on GitLab (`.gitlab-ci.yml`):

- **Authority**: GitHub is the primary source of truth for branch protection, code review, release creation, and deployments.
- **GitLab Role**: Supplementary security scanning (GitLab SAST and Secret Detection templates) and mirror integrity.
- **Parity via `npm run ci:gates`**: To prevent divergence, GitLab invokes the unified `npm run ci:gates` entry point (hygiene, script tests, blocking architecture audit, budget check, duplicate scan, Prettier check, ESLint, and Vitest) matching GitHub's validation logic identically.
- **Jobs**: `ci_quality_gates` (`npm run ci:gates`), `server_tests`, `docs_sync_check` (merge requests only), `build_app` (artifact `dist/`, 1 day); npm cache in `.npm/`.
