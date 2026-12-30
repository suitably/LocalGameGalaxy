en: **One shape:** Melodiq and server buttons look like all others, and the boxes in Werewolf are as round as other cards.
de: **Eine Form:** Knöpfe in Melodiq und beim Server sehen aus wie überall, Kästen in Werwolf sind rund wie andere Karten.

- **Buttons have one shape** (#2372): 35 buttons and the _List / Grid_ and _Card size_ switches drew themselves fully round; they now take the 12px corners of the theme, and `check:architecture` fails on a new pill button.
- **No more 4px corners** (#2372): a `<Paper>` without a radius of its own gets 20px and an alert 12px from the theme (`MuiPaper`, `MuiAlert`), among them the boxes of the Werewolf night, the day and the room setup.
