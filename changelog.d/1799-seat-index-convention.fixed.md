en: **Table:** hand counts and supplies in the player overview no longer include the neighbour's.
de: **Spieltisch:** Handkarten und Vorrat in der Übersicht zählen nicht mehr die des Nachbarn mit.

- **Tabletop: seats count from 0 everywhere** (#1799): `SeatWidget.index` and `ownerSeat` are compared directly (`logic/seatIndex.ts`), VirtualTabletop imports are converted, and older saved imports are moved on load.
