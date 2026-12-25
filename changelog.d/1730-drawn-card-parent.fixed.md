en: **Table:** dealt cards stay in their hand or tray when you move a selection.
de: **Spieltisch:** Ausgeteilte Karten bleiben in Hand oder Ablage, wenn du eine Auswahl verschiebst.

- **Tabletop: drawn cards belong to their holder** (#1730): `DRAW_CARD` sets `parent` with `childIds`, going into a deck clears it, and `MOVE_WIDGETS` leaves everything listed in a holder in place.
