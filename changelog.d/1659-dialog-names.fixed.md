en: **Screen readers** now say what a dialog is for, such as entering a score in Five Dice.
de: **Screenreader** sagen jetzt an, wozu ein Dialog dient, etwa beim Eintragen der Punkte in Fünf Würfel.

- **Dialogs have an accessible name** (#1659): score entry in Five Dice, role description and role editor in Werewolf, solved word in Draw & Guess, the Melodiq welcome on phones, both notification dialogs and "Players on this device". Without a `DialogTitle`, `dialogName()` from `src/lib/a11y.ts` names the dialog.
