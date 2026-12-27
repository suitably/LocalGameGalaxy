en: **Game table:** the rules of an imported game can no longer cover the app or load images from other sites.
de: **Spieltisch:** Regeln importierter Spiele können die App nicht mehr verdecken oder fremde Bilder laden.

- **Game table: rules text of imported games is shown without its own styling** (#2193): `style` and `class` in the rules of a game file could lay a fake page over the whole app and load an image from any host. Only the structure of the text and links to web pages remain; a link always opens in a new tab.
