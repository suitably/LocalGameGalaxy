en: The app starts faster: Melodiq's song library loads only with Melodiq.
de: Die App startet schneller: Die Melodiq-Songbibliothek lädt erst mit Melodiq.

- **App start without Melodiq's library** (#1444): the queue route's `SongsProvider` moved into the lazy page chunk, so Dexie, the score parsers and fflate are no longer statically reachable from the entry.
