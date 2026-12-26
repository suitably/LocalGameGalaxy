# Contributing to LocalGameGalaxy

Thank you for contributing to LocalGameGalaxy! To maintain code quality, consistency, and clean git histories, please follow these guidelines when submitting contributions.

Found a security problem? Report it privately as described in [SECURITY.md](SECURITY.md), not in a public issue or pull request.

---

## 1. Branch Naming Conventions

All branch names should be lowercase and hyphen-separated, prefixed by the type of change being introduced:

- **Features**: `feature/[short-description]` (e.g., `feature/latency-calibration`)
- **Bugfixes**: `bugfix/[short-description]` (e.g., `bugfix/pitch-scoring-leak`)
- **Documentation**: `docs/[short-description]` (e.g., `docs/testing-guide`)
- **Refactoring**: `refactor/[short-description]` (e.g., `refactor/api-client-unification`)
- **Chore/Maintenance**: `chore/[short-description]` (e.g., `chore/dependency-upgrade`)

---

## 2. Commit Message Guidelines

We enforce the **Conventional Commits** specification. Commit messages should have the following format:

```
<type>(<scope>): <description>

[optional body]

[optional footer(s)]
```

### Types

- `feat`: A new feature (e.g., `feat(melodiq): add audio latency calibration slider`)
- `fix`: A bug fix (e.g., `fix(webrtc): prevent listener leak on session restart`)
- `docs`: Documentation-only changes (e.g., `docs(tech): create secrets management guide`)
- `style`: Changes that do not affect the meaning of the code (formatting, white-space, semi-colons, etc.)
- `refactor`: A code change that neither fixes a bug nor adds a feature (e.g., `refactor(werewolf): split roles editor component`)
- `perf`: A code change that improves performance (e.g., `perf(canvas): optimize particle renderer physics`)
- `test`: Adding missing tests or correcting existing tests (e.g., `test(parser): add test coverage for USDB scraper`)
- `chore`: Build processes, tooling configuration, or dependency updates (e.g., `chore(root): install vitest and prettier`)

---

## 3. Pre-Contribution Checklist

Before pushing your branch or opening a pull request, you **must** run the following checks locally:

1. **Code Formatting**: Ensure all files are formatted using Prettier:
   ```bash
   npx prettier --write src server/src server/test signaling/src scripts
   npm run check:format
   ```
2. **Linting**: Ensure there are no ESLint warnings or errors:
   ```bash
   npm run lint
   ```
3. **Building**: Ensure the TypeScript compiler and Vite bundling compile without errors:
   ```bash
   npm run build
   ```
4. **Quality gates**: hygiene, architecture, component budget, duplicates, lint and tests in one go (the same checks Husky and CI run):
   ```bash
   npm run quality-gates
   ```
5. **Docs**: if you change architecture, a game, storage keys, sync messages or server routes, update the owning doc in `docs/` and add a fragment `docs/log.d/YYYY-MM-DD-<slug>.md` (rules in [docs/workflows/knowledge-base-maintenance.md](docs/workflows/knowledge-base-maintenance.md)).
6. **Changelog**: user-facing changes add a fragment `changelog.d/<slug>.<type>.md` (types and format: [changelog.d/README.md](changelog.d/README.md)); never edit `CHANGELOG.md` directly. If players or hosts notice the change, start the fragment with one short line for them in each language, which the app shows under "What's New": good `en: **Larger text:** choose the text size under Settings, General.`, bad `en: useTextSize() hook (#1162)` ([rules](changelog.d/README.md#the-line-for-users)). `npm run check:changelog` validates fragments. PRs titled `chore|refactor|style|test|docs|perf:` or labelled `no-changelog` need none.

---

## 4. Pull Request Workflow

1. **Create a Branch**: Fork the repo or create your branch locally using the naming conventions above.
2. **Develop**: Keep changes focused and small, respecting SOLID design principles.
3. **Validate**: Ensure all tests and static analysis checks pass.
4. **Open a Pull Request** (the form is prefilled from [`.github/pull_request_template.md`](.github/pull_request_template.md)):
   - Provide a clear, descriptive title.
   - Describe the changes in the PR body.
   - Link any related issues (e.g., `Closes #78`).
5. **Review**: Address review feedback and update the branch as needed.

## 5. Releases

Releases are not cut by hand. `.github/workflows/changelog-release.yml` runs weekly (or via **Run workflow**, with an optional bump or exact version): it computes the next version from the fragment types (`added`/`changed`/`deprecated`/`removed` → minor, `fixed`/`security` → patch), collects `changelog.d/` into `CHANGELOG.md` (user lines into the app's `src/lib/whatsNew/releases.json`) and `docs/log.d/` into `docs/log.md`, bumps every `package.json`, `package-lock.json` and the Android `versionName`/`versionCode`, and opens the PR `release/vX.Y.Z`. Merging it tags `vX.Y.Z`, and `release.yml` publishes the release with the changelog section as its text. Details: [docs/workflows/ci-cd-pipelines.md §2.6](docs/workflows/ci-cd-pipelines.md#26-changelog-release-pr--tag-changelog-releaseyml).

## 6. Licence of contributions

Contributions are accepted under the licence the project itself uses (inbound = outbound):

- By submitting a contribution (pull request, patch, or text or images for the app) you license it under [`AGPL-3.0-or-later`](LICENSE). A change to a file for which [`REUSE.toml`](REUSE.toml) records another licence is under that file's licence.
- You keep your copyright. You confirm that the contribution is your own work or that you have the right to submit it under this licence.
- Name third-party material (code, images, sounds, word lists) with its source and licence in the pull request and add its entry to `REUSE.toml` ([rules](docs/tech/dependencies.md#1-reuse-compliance)).
- There is no contributor agreement to sign, and no sign-off (`git commit -s`) is required.

## 7. Code of conduct

The [Code of Conduct](CODE_OF_CONDUCT.md) applies to issues, pull requests and every other project space. Report a problem with someone's behaviour to [support@nexumia.de](mailto:support@nexumia.de), not in a public issue.
