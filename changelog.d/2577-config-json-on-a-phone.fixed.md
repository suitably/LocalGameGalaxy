en: Server setup on a phone: saving the configuration no longer connects the app to the phone itself.
de: Server-Einrichtung am Handy: Die Konfiguration zu speichern verbindet die App nicht mehr mit dem Handy.

- **Saving `config.json` on a phone connects to nothing** (#2577): Android and iPhone cannot run the server, so `http://localhost:3000` was never there. The setup screen now says how to connect, and the connect form fills in the saved token once the computer's address is typed.
