en: **Contrast themes:** With a high-contrast theme of the system you can see again what is selected.
de: **Kontrastdesigns:** Mit einem Kontrastdesign des Systems ist wieder zu sehen, was ausgewählt ist.

- **Contrast themes of the system show what is chosen** (#2279): under `forced-colors: active` selected toggle buttons, list and menu entries, tabs, table rows and pressed buttons and chips take the system's selection colours (`src/lib/themeForcedColors.ts`), the chosen Sudoku cell has a frame and a crossed Color Rows number keeps its X in a light contrast theme. Buttons and chips that show a choice (difficulty in Sudoku, mode in Word Guess, player choices in Werewolf, speed and parts in Melodiq, sheets, hand tabs, albums) now also tell screen readers that they are chosen.
