en: **Library sharing:** if the other device's list cannot be read, the app says so and offers "Try again".
de: **Bibliothek teilen:** Ist die Liste des anderen Geräts nicht lesbar, zeigt die App „Erneut versuchen“.

- **Library sharing: a failed list is no longer shown as an empty library** (#2528): "Copy from another device" shows the error with "Try again", which needs no new code while the share is open and asks for one when it has ended. Until the list has arrived the page shows that it is loading, and a list read before stays when reading it again after a copy fails. In German a running item now reads "Wird kopiert"; before, it had the same label as a finished one.
