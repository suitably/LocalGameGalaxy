en: **When a screen crashes,** the app now says so in your language and offers ways out and a report.
de: **Stürzt eine Ansicht ab,** sagt die App das jetzt in deiner Sprache und bietet Auswege und eine Meldung an.

- **Crash screen** (#1583, #1521, #1497): hub, settings, "page not found" and the TV start page have their own error boundary like the games, so the header stays. The screen is translated, offers "Retry", "Reload", "Home" and "Report a problem" filled in with the error (addresses without server, query and fragment), and keeps the raw message in the details. Rejected promises nobody caught are logged with the scope `unhandled`.
