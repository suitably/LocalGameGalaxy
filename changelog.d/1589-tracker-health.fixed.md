en: A secure (wss) signaling tracker is no longer reported as not responding when it works.
de: Ein sicherer (wss-)Tracker wird nicht mehr als nicht erreichbar gemeldet, obwohl er läuft.

- **Tracker health check** (#1589): `wss:` is checked over https and keeps its path; an http tracker on an https page shows the mixed-content hint.
