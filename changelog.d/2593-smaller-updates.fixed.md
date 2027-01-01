en: **Updates:** a new version that changes nothing in the app no longer downloads the games again.
de: **Updates:** Eine neue Version ohne Änderung an der App lädt die Spiele nicht mehr erneut herunter.

- **Smaller updates** (#2593): every deploy renamed the entry script and the 67 files that import it (0.8 MB gzipped), because the version and the What's New texts were part of the code. The version is now in `index.html`, the texts have file names without a hash, and `npm run check:stable-build` guards it in CI.
