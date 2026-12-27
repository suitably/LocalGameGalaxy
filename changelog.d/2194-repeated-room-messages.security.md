en: **Party rooms:** strangers can no longer disturb a running game by sending recorded moves again.
de: **Party-Räume:** Fremde können ein laufendes Spiel nicht mehr stören, indem sie aufgezeichnete Züge erneut senden.

- **Party rooms: a recorded move is carried out once** (#2194): room messages pass public brokers, where anyone can record the encrypted bytes and send them again. After 64 newer messages or a reload of the host's page, the host took them as a new move, so a repeated roll used up a throw. Messages now carry a number inside the encryption, and a device takes each number of a sender once, also after a reload. Devices on an older version can still play along; their messages are not protected yet.
