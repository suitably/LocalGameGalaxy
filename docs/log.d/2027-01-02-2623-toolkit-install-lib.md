## 2027-01-02 — Party Games: phosh-toolkit v0.34.0, installed with its own script, #2623 (Claude Code)

- [linux-host-app](../tech/linux-host-app.md) §5 and §6, [dependencies](../tech/dependencies.md) §5: the module, the workflows and the release script move from v0.27.0 to v0.34.0 (§5 of dependencies still said 0.15.0). Code outside `docs/` changed.
- The manifest runs the toolkit's `scripts/install-lib.sh /app` instead of copying `lib/phosh_toolkit/*.py`, so the toolkit can turn a grown module into a folder (nexumia-de/phosh-toolkit#301).
- Users notice one thing of the new package: Report a Problem asks the keyring in the background, so its password prompt no longer blocks the window.
- New in §6: `check_pins.py --strict` shows whether all six pins name the same toolkit commit.
