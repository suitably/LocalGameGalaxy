en: **Printing:** A Five Dice score sheet printed from a computer is now complete, down to the lower total.
de: **Drucken:** Am Computer gedruckt ist der Spielzettel von „Fünf Würfel“ jetzt vollständig, bis zur Summe unten.

- **Layouts stand still while printing** (#2280): width queries flipped to the narrower paper after the browser had counted the pages, so a page that React rebuilt lost its end. Every `useMediaQuery` now keeps its answer between `beforeprint` and `afterprint` (`src/lib/printStableMedia.ts`).
