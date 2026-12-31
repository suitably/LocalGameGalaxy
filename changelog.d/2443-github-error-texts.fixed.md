en: **GitHub:** when testing the token or publishing the GuessArt word catalogue fails, the app says why in your language.
de: **GitHub:** Scheitert der Token-Test oder das Veröffentlichen des GuessArt-Wortkatalogs, steht der Grund auf Deutsch da.

- **GitHub errors in the app's language** (#2443): the results of `src/lib/github.ts` have a code (`no_token`, `denied`, `not_found`, `offline`, `failed`) that `githubErrorText` translates; GitHub's own text is a detail in brackets. GuessArt's publish page names a missing token and links to its setting. The placeholder of Melodiq's fallback background is only an address, without the English "e.g.".
