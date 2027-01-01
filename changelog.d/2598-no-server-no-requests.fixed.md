en: **Melodiq:** without a server, it no longer reports a failed connection but offers a song folder or the setup.
de: **Melodiq:** Ohne Server meldet es keinen Verbindungsfehler mehr, sondern bietet Ordner oder Einrichtung an.

- **No requests without a server** (#2598): a device on which no companion server was set up no longer asks `http://localhost:3000`. Melodiq, Game Table, the party and the other callers ask `companionConnection()`; only the server settings try the default address.
