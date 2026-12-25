en: **Melodiq:** a phone or TV opened without an invite link now uses the servers from your connection settings.
de: **Melodiq:** Handy oder TV ohne Einladungslink nutzen jetzt die Server aus deinen Verbindungseinstellungen.

- **Melodiq: phone and TV use the same tracker list as the host** (#1520): without `?tracker=` they build it with `activeTrackerUrlsFromStorage` (companion server, public and custom trackers, per-tracker switches) instead of reading only the custom ones.
