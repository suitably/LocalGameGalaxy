## 2026-12-23 — GuessArt and Storyteller: changes to players apply to the stored game (agent)

- `tech/data-models.md` "Player seats": `updateGameDetails` takes a change (`PlayerChange`), not a list; sharing a joined player's link again keeps their seat; `importSnapshot` compares with the stored game inside the write (#1302).
- `tech/persistence.md`: `updateItem` reads and writes a raw IndexedDB row in one transaction.
