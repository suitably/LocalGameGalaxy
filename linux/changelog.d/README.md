# Changelog fragments (Party Games)

Every pull request that changes something users of the Linux app notice
adds one file here: `<slug>.<type>.md` with one sentence for users, in
English, e.g. `download-list.feature.md`. Types: `feature` (new),
`improvement` (better), `fix` (repaired). Blank lines separate several
entries in one file.

The release pull request collects them into the `<release>` of
`data/de.nexumia.Ludus.metainfo.xml`, which GNOME Software, the About
dialog and the GitHub release show, and deletes them. Changes that
users do not notice (docs, tests, CI) need no fragment; the pull request
then gets the label `no-changelog` if the check asks for one.

These fragments are separate from the repository's `changelog.d/`, which
is the changelog of the Nexumia web app and servers. Details:
`docs/tech/linux-host-app.md`.
