en: **Games over days:** a move also reaches everyone after connection trouble when you have closed the game.
de: **Spiele über Tage:** Ein Zug kommt nach Verbindungsproblemen auch an, wenn du das Spiel geschlossen hast.

- **A broker that comes back is caught up without the game's screen** (#2313): when a connection to one of the two brokers broke during a move in Draw & Guess or Storyteller and the game was closed before it was back, players who only reach that broker did not get the move, or an old state replaced the answer to it. The device now reads what the broker keeps in the background, stores it if it is newer, and publishes the newest state, as long as the app is open.
