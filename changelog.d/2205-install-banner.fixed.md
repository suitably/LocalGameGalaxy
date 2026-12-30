en: **Install banner:** once closed it stays closed. You can still install the app under Settings → About.
de: **Installationshinweis:** Einmal geschlossen bleibt er weg. Installieren geht weiter unter Einstellungen → Info.

- **Hub: the install banner stays closed** (#2205): the answer is kept in `localStorage` instead of `sessionStorage`. Settings → About has an "Install app" section while the app can be installed; all install buttons share the browser's one offer (`src/lib/installPrompt.ts`).
