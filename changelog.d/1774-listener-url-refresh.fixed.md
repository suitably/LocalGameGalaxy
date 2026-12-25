en: **Party room:** guests on the direct connection get back in after the host's server restarts.
de: **Party-Raum:** Nach einem Neustart des Servers kommen Gäste über die Direktverbindung wieder rein.

- **Party room: the host page finds a restarted room listener** (#1774): a crash of the listener or a restart of the companion server gave it a new control URL, and the host page tried the old one for ever; guests in a room without internet stayed out until the host reloaded. The invite QR code also takes over changed addresses.
