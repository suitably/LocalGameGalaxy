en: **What's New keeps up:** it now starts with what changed since the last version.
de: **Neuigkeiten auf dem neuesten Stand:** Sie beginnen jetzt mit allem, was seit der letzten Version neu ist.

- **What's New shows unreleased changes, releases are cut daily** (#2503): a web build lists the user lines of the changelog fragments no release has collected yet under "Since version X.Y". `changelog-release.yml` runs every day instead of on Mondays, opens a release pull request only when a fragment has lines for users, and leaves an open one with a reviewer's commits alone.
