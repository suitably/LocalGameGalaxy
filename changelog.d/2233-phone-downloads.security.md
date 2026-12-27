en: **Melodiq:** phones that may only download songs can no longer replace a song that is already there.
de: **Melodiq:** Handys, die Songs nur herunterladen dürfen, können vorhandene Songs nicht mehr ersetzen.

- **Phones that may only download cannot replace a song** (#2233): a phone with the role queue manager could download a song with the artist and title of an existing one, which replaced its recording and removed its stems, because the host asks the server with its own key. The host now marks such downloads as new songs only, and the server, or the Android app when it hosts the songs itself, refuses them for a song that is already there. Needs an updated companion server; an older one ignores the mark.
