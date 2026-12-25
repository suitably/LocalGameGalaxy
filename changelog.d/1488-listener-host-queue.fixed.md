en: **Party room:** guests stay connected when the host's page is frozen or busy for a moment.
de: **Party-Raum:** Gäste bleiben verbunden, wenn die Seite des Hosts kurz hängt oder beschäftigt ist.

- **Room listener: a stuck host page no longer stalls the room** (#1488, #1773, #1804): frames to the host page go through a bounded queue with its own writer instead of being written under the hub's lock. A host page that falls behind gets the roster again, and a WebSocket that takes no data for 5 s is closed so that the page reconnects. The 2,000 limit of a guest's hello now counts bytes in the web app too, as in the listener.
