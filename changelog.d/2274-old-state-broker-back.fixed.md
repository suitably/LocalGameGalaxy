en: **Games over days:** after connection trouble, a game no longer jumps back to an earlier turn.
de: **Spiele über Tage:** Nach Verbindungsproblemen springt ein Spiel nicht mehr auf einen früheren Zug zurück.

- **An old state no longer replaces a newer one on a broker that comes back** (#2274): when one of the two brokers was out of reach during a move in Draw & Guess or Storyteller, the device sent it that move once it was back, even if another player had moved since. It now reads what that broker keeps first and sends the newest state it knows. A turn that arrives after Draw & Guess was left is no longer lost for the open page either: it is read when the list is shown again.
