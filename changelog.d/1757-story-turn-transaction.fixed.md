en: **Storyteller:** closing the app while a turn is being saved no longer blocks the story for good.
de: **Geschichtenschreiber:** Schließen beim Speichern eines Beitrags blockiert die Geschichte nicht mehr.

- **Storyteller: a turn is stored whole or not at all** (#1757): the text and the step to the next writer are written in one transaction (`commitTurn`). Before, an app closed between the two could never hand in that turn again. A story already stuck this way goes on after the stored text when it is opened or arrives from another device. Deleting a story removes it and its entries in one transaction as well.
