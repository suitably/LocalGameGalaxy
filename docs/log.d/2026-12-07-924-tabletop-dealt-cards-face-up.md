## 2026-12-07 — Spieltisch: dealt cards show their faces after a host reload, hand cards can be flipped (agent)

- `tech/tabletop-engine.md`: sync resync on a delta from an unknown host (not before the own game load), `keyedSeats` in `STATE_SNAPSHOT` (§ Sync, § Private hands); hand cards follow `faceUp`, flip one card or the whole hand (§ Hand dock). Code changed in `src/games/tabletop` and `src/modules/room-game/sealed/sealChannel.ts` (#924).
