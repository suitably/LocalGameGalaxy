# Changelog fragments

Every user-facing PR adds one file here instead of editing `CHANGELOG.md`, so parallel PRs never conflict (#593).

- **Name:** `<slug>.<type>.md`, slug in lowercase (`a-z`, `0-9`, `-`, `.`, `_`), best the issue number plus a word or two: `592-supply-chain-hardening.added.md`.
- **Type** (heading in `CHANGELOG.md`, version bump): `added` (Added, minor), `changed` (Changed, minor), `deprecated` (Deprecated, minor), `removed` (Removed, minor), `fixed` (Fixed, patch), `security` (Security, patch).
- **Content:** one or more Markdown bullets in the `CHANGELOG.md` style, no headings. Text without a leading `- ` becomes one bullet.

```md
- **Tabletop: shuffle animation** (#556): a shuffled deck briefly riffles its two halves …
```

## The line for users

What players or hosts notice also gets one line per app language **at the top of the file**. The app shows it under "What's New" (#1326): the website from the merge on, in the section "Since version X.Y", everything else with the release. It never appears in `CHANGELOG.md`. A fragment without these lines (groundwork, internal, server operation) stays in `CHANGELOG.md` only and does not start a release by itself.

```md
en: **Join with one scan:** guests on the same Wi-Fi join a party room from the QR code, without internet.
de: **Beitreten mit einem Scan:** Gäste im selben WLAN kommen per QR-Code in den Party-Raum, ohne Internet.

- **Party room: join with one scan** (ADR-0014 path A, #1138): when the host's device runs the server with …
```

- One short sentence: what somebody can now do or no longer runs into, with the names the app uses in that language.
- At most 120 characters, optionally with one bold start (`**Lead:** rest`). No code, file names, links, issue or ADR numbers.
- Always both `en:` and `de:`.

Bad: `en: **Serverless rooms, groundwork** (ADR-0014): compactSdp.ts encodes the handshake, not used by any screen yet.` It names a file and a decision record, and nobody can do anything new; leave the line out.

The app picks the order by rule: `added`, `changed`, `deprecated`, `removed`, `fixed`, `security`, within a type by file name. The first three lines of a release are its highlights, the rest is folded. A release whose lines are all `fixed` or `security` shows no notice.

`npm run check:changelog` validates the files (CI precheck). The release workflow (`.github/workflows/changelog-release.yml`) runs every day and, when at least one fragment has the lines for users, collects all of them into a `## [X.Y.Z]` section and deletes them (#2503). Flow and commands: [docs/workflows/ci-cd-pipelines.md](../docs/workflows/ci-cd-pipelines.md#26-changelog-release-pr--tag-changelog-releaseyml).
