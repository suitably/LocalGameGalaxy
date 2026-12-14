## 2026-12-14 — Melodiq: guests leave on disconnect, watch-only is kept (agent)

- `tech/melodiq-architecture.md` §2.6: a phone player has one id, its device id; a guest leaves with its phone unless the host list names it; "watch only" is `PlayerConfig.watchOnly`, hidePitch is `hidePitchFor(wanted, watchOnly)`.
- Pinned quirks of the guest id and of the watch-only reset in `gameplay/logic/rosterReconcile.ts` are fixed and their tests changed.
