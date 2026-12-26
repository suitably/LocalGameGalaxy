en: **Android app:** scores, settings and tokens no longer go into Google's cloud backup.
de: **Android-App:** Spielstände, Einstellungen und Zugangsschlüssel landen nicht mehr in Googles Cloud-Sicherung.

- **Android app: no app data in the cloud backup** (#1478): the server token and the GitHub token are in the WebView storage, which Android backed up to the Google account. A direct transfer to a new phone still copies everything (Android 9 and newer); after a lost or reset phone, scores and settings cannot be restored.
