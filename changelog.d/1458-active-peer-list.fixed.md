en: **Melodiq:** hosting many phones no longer fills this device's storage with old connections.
de: **Melodiq:** Viele Handys am Gastgeber füllen den Gerätespeicher nicht mehr mit alten Verbindungen.

- **WebRTC host: connection ids are no longer stored** (#1458): the host kept the random id of every phone connection in `<gameId>_active_peer_ids` for good and crashed on a stored value that is not a list. Which phones take part now lives in memory (`logic/hostPeers.ts`), a phone that was switched off stays off by its device id when it reconnects, and the old entry is removed.
