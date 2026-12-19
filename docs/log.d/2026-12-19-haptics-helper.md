## 2026-12-19 — One vibrate() helper for haptic feedback (agent)

- New `src/lib/haptics.ts` (`vibrate(pattern)`): no-op without `navigator.vibrate`, errors swallowed. Replaces the four direct `navigator.vibrate` calls (Knister dice roller, tabletop hand card flick, tabletop long-press, scripted card table turn cue); durations unchanged.
- Listed in `tech/architecture.md` §3.2 (shared-code table); code changed outside `docs/`.
