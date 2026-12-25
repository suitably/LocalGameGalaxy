en: **Table:** pieces no longer snap into a grid that begins at the edge of the board when dropped outside it.
de: **Spieltisch:** Teile rasten nicht mehr in ein Raster am Brettrand ein, wenn sie daneben landen.

- **Tabletop: a snap grid may start at 0** (#1800): `snapToGridCoords` took a bound of 0 for "no bound" and refused snaps further than 1000 px away.
