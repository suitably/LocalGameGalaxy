en: **No sudden reload:** a new version no longer interrupts a running game; it loads on the start page or when you tap Reload.
de: **Kein plötzliches Neuladen:** Eine neue Version unterbricht kein laufendes Spiel mehr, sie lädt auf der Startseite.

- **App update: no forced reload** (#1456): the service worker waits (`registerType: 'prompt'`) instead of reloading the page seconds after the start; the new build is loaded on the idle hub, elsewhere one toast offers "Reload" (`src/lib/appUpdate.ts`, `src/features/appUpdate/`).
