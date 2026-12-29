en: **Dark mode:** On a computer, scroll bars and the arrows of number fields are now dark too.
de: **Dunkler Modus:** Am Computer sind Bildlaufleisten und die Pfeile von Zahlenfeldern jetzt auch dunkel.

- **`color-scheme` follows the colour mode** (#2278): the app never set it, so the browser drew scroll bars and number field arrows for a light page. `src/index.css` now sets it on `html` for the system scheme, the stored setting and the mode of the running app; TV views stay dark, print is light.
