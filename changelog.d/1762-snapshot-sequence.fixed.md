en: **Table:** a move made while somebody joins is no longer lost on the other devices.
de: **Spieltisch:** Ein Zug, während jemand beitritt, geht auf den anderen Geräten nicht mehr verloren.

- **Tabletop: snapshots carry their own sequence number** (#1762): the host reads table and number together before it seals the hands, so the following delta is not taken for a duplicate.
