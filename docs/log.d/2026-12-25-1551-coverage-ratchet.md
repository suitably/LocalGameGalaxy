## 2026-12-25 — Coverage ratchet keeps its floors (agent)

- `tech/testing-guide.md`: `check:coverage -- --update` only raises floors (`--allow-drop <file>` to lower one), and a baselined file missing from the report fails (#1551).
