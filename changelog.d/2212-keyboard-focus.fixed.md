en: **Keyboard and screen reader:** The focus stays on the roll button and moves along when a game starts.
de: **Tastatur und Screenreader:** Der Fokus bleibt beim Würfeln am Knopf und wandert beim Spielstart mit.

- **Keyboard and screen reader: the focus is no longer lost or hidden** (#2212): the roll buttons of Five Dice, Dice Grid and Qwixx use `aria-disabled` instead of `disabled` (`RollButton`), so Enter rolls again; when a game shows its next screen without a new address, the focus moves to its heading (`useScreenFocus`); the sticky Start bar no longer covers the focused control (`scroll-padding-bottom`).
