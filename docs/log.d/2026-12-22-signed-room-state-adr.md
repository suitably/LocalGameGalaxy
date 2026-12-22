## 2026-12-22 — ADR-0017: signed room state and presence (Claude Code)

- New `adr/0017-signed-room-state.md` (#1258): signing key, who may state the room, handover and takeover, replay, older apps, screens, cost, limits.
- `open-questions.md`: Q48 points to the ADR; new Q50 (game messages of games without secrets are unsigned).
- `adr/0015-two-host-devices.md` §5 and alternatives: links to the ADR.
- Revised after the design review of PR #1263: a signing key per page that the device key vouches for with the asker's random value, rules for a newcomer, for two hosts at once and for a recorded farewell, a shorter limit for the old host, a section on limits, the rollout with the Android app.
- Revised after the second design review: one question per device key with bounds, the first counter after an answer, an accepted state replaces the known one, only the named backup takes over by itself, giving the room back once and only within 2 minutes, device codes when a newcomer has to choose, limits and required tests completed. New Q51: the defaults the maintainer can still change.
- The maintainer accepted the four defaults of Q51: recorded in the ADR, question removed.
