# Imposter

Pass-the-device word deduction: everyone but the imposters sees the same secret word, the imposters see only a related hint. Players describe, discuss and vote. In a party room every player reads their card on their own phone.

## Entry files

- `ImposterEntry.tsx`: picks the one-device game or the party room.
- `ImposterGame.tsx`: one-device game (phases from setup to result).
- `ImposterRoomGame.tsx`: party-room game.
- `definition.tsx`, `index.ts`: game registration and exports.

## Folders

- `components/`: setup, handover, timer, voting, result and rules dialog; `room/` holds the party-room views.
- `hooks/`: round state (`useImposterGameState`), setup state and the room (`useImposterRoom`).
- `logic/`: pure functions with Vitest tests, the party-room reducer (`imposterRoom.ts`) and the word database (`db.ts`, `dbSeeder.ts`).

Database, storage keys and catalogue facts: [persistence.md](../../../docs/tech/persistence.md) and [game-catalog.md](../../../docs/tech/game-catalog.md).
