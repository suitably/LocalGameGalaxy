en: **Show on TV:** pairing with the TV app recovers when the connection drops before the TV answers.
de: **Auf TV zeigen:** Das Koppeln mit der TV-App klappt auch, wenn die Verbindung kurz abbricht.

- **WebRTC: reconnect after a lost connection** (#1461): `useWebRTCClient` also searches the host again when the caller leaves `autoConnect` at its default (TV app pairing, which then sends its route again), and leaving a screen within 1.5 s after a connection loss no longer starts a search that nothing stops.
