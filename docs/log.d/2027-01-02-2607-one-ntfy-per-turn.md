## 2027-01-02 — One ntfy message per turn with a push relay, #2607 (Claude Code)

- [sync-protocol](../tech/sync-protocol.md) §5: who publishes to ntfy, and the answer of the relay's `/notify`. Code outside `docs/` changed.
- Decision: the device looks for the target's topic in the relay's answer instead of only at `ntfySent`, because that number also counts the game's own topic.
- Decision: when phone and relay use different ntfy servers, both still publish, as the sending device does not know which one the target listens to.
