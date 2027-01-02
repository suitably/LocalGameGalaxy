en: **Game Table:** a card put into the area or hand it already lies in still counts there.
de: **Spieltisch:** Eine Karte, die erneut in ihre Ablage oder Hand gelegt wird, zählt dort weiter mit.

- **Tabletop: a holder keeps a card that is put into it a second time** (#2697): `SNAP_TO_HOLDER` into the holder the card already lies in, e.g. from a button with the step `PLACE_IN_HOLDER` pressed twice, lists the card exactly once, as the last one. Before, the holder dropped it from `childIds` while the card still named it as `parent`.
