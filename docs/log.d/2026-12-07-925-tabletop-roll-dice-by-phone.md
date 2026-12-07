## 2026-12-07 — Spieltisch: a die roll animates on every device (agent)

- `tech/tabletop-engine.md` § Table gestures: `ROLL_DIE` raises `DieWidget.rollCount`, `DieWidgetView` spins the die when it grows, so the host also animates a phone's roll. Code changed in `src/games/tabletop` (#925).
