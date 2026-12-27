## 2026-12-27 — The werewolf role editor stores every change (Claude Code)

- `tech/werewolf-architecture.md` §2: `RoleEditor` keeps no copy of the roles; a saved, deleted or reset role goes to `werewolf-custom-roles` at once (`logic/roleEdits.ts`), and the role form asks before it drops changes (#2202).
