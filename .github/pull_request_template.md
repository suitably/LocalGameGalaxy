<!--
Title: Conventional Commits, e.g. "fix(dice): keep the held dice".
CI reads the title, this text and the labels. A title starting with chore:, refactor:, style:, test:,
docs: or perf: (no scope), or the label no-changelog, means no doc or changelog update is expected.
Details: CONTRIBUTING.md; its section 6 says under which licence contributions are accepted.
-->

Closes #

## What changes

## How it was checked

## Checklist

- [ ] `npm run quality-gates` passes; `npm run build` too if app code changed
- [ ] `server/` changed: `cd server && npm run build && npm test`
- [ ] Users notice it: `changelog.d/<slug>.<type>.md`, starting with one `en:` and one `de:` line
- [ ] New or changed UI text is in both `public/locales/de` and `public/locales/en`
- [ ] Architecture, data, storage keys, sync messages, routes or games changed: owning doc in `docs/` updated and a `docs/log.d/` fragment added
