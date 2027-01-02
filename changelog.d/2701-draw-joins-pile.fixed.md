en: **Game Table:** in imported games, a card drawn or dropped onto an area with a pile now joins that pile.
de: **Spieltisch:** In importierten Spielen kommt eine Karte auf einer Ablage mit Stapel jetzt auf diesen Stapel.

- **Tabletop: a holder with a pile puts its cards there** (#2701): `DRAW_CARD` and `SNAP_TO_HOLDER` find the pile deck of a PlayingCards.io / VirtualTabletop holder the same way, also when it only lies on the holder, as imports leave it. The card is counted and shuffled with the pile. Drawing from that pile into its own holder changes nothing. The routine condition `count` and the trigger `onDrop` include the pile. So do the card on the table and the card count of a target on phones. A pile of another holder lying on it is not used.
