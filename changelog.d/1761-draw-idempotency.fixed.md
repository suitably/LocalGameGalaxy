en: **Draw pot:** after a lost connection, tapping again shows the same lot instead of drawing a second one.
de: **Lostopf:** Nach einem Verbindungsabbruch zeigt erneutes Tippen dasselbe Los, statt ein zweites zu ziehen.

- **Draw pot: a lost answer no longer costs a second lot** (#1761): the app sends a `requestId` with each draw, and the Cloudflare worker and the companion server answer a repeated one with the draw they already made; after a failed connection the page reloads the pot and shows a draw that did arrive.
