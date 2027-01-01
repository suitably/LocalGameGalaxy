---
type: Game Architecture
title: Werewolf Game Module Architecture
description: Architecture of the Werewolf moderator engine, role state machines, night resolution order, and player setup.
resource: src/games/werewolf/
tags: [werewolf, social-deduction, state-machine, roles]
status: stable
generated:
  at: 2026-09-27T10:00:00Z
  by: previous-agent
verified:
  by: claude-code
  at: 2027-01-01T00:00:00Z
  method: '2027-01-01: players of the setup in section 2 written from the code (#2645); 2026-12-31: end of the game in sections 2 and 5 written from the code (#2445); 2026-12-31: sentences about deaths in section 6 written from the code (#2446); 2026-12-30: names in section 5 written from the code (#2339, #2353, #2356); 2026-12-29: role list of the setup in section 2 written from the code (#2246, #2245); 2026-12-26: help texts in section 6a checked against WerewolfEntry.tsx (#2182); 2026-12-26: Dorfmatratze in section 3.3 checked against logic/nightActions/killActions.ts (#2157); 2026-12-26: roles of the room game in section 6a checked against logic/werewolfRoomRules.ts and hooks/useWerewolfSetup.ts (#1644); 2026-12-26: win table in section 4 checked against logic/utils.ts (#1643); 2026-12-24: start of a night in section 3.3 written from the code (#1415); 2026-12-24: hunter shot at dawn in sections 3.2, 3.3 and 4 written from the code (#1406); 2026-12-24: uses per game in section 5 written from the code (#1404); 2026-12-24: nightTurn in sections 3.1 and 3.3 written from the code (#1403); 2026-12-24: order of hunter shot and win check in section 4 checked against logic/deathResolution.ts (#1384); 2026-12-24: calling order in section 3.3 written from the code (#1383); 2026-12-22: sections 3.3 (protection), 4 and 6a (skipping) checked against logic/ (#1175); 2026-11-16: component tree in section 2 re-checked against src/games/werewolf/components with ls and grep; other sections not re-verified since the 2026-10-18 audit; 2026-11-22: section 6a written from the party-room code'
---

# Werewolf Game Module Architecture

> [!NOTE]
> This document covers the Werewolf game module architecture. For Melodiq, see [melodiq-architecture.md](melodiq-architecture.md).

---

## 1. Module Overview

Werewolf is the primary game module and the oldest feature in LocalGameGalaxy. It is a fully offline, moderator-assisted social deduction game. The app serves as a **digital game master** — managing roles, narrating night phases via Text-to-Speech (TTS), and tracking win conditions automatically.

**Entry Point**: `src/games/werewolf/WerewolfGame.tsx`

---

## 2. Component Hierarchy

```
WerewolfGame.tsx              ← Root; wraps WerewolfGameProvider (context/WerewolfGameContext.tsx)
└── components/
    ├── ContinueGameDialog.tsx    ← Resume or discard a saved game
    ├── GameSetup.tsx             ← Player management, role selection (setup/RoleSelectionGrid, setup/RoleDescriptionDialog)
    │   └── RoleEditor.tsx        ← Role customization list (RoleEditDialog.tsx, editor/AbilityEditor.tsx)
    ├── RoleReveal.tsx            ← Pass-device individual role reveal flow
    ├── NightPhase.tsx            ← Night phase UI; triggers TTS narrator (hooks/useTTS.ts)
    │   ├── night/StandardRoleNight.tsx  ← Built-in role actions (roles/*View.tsx per role)
    │   ├── night/CustomRoleNight.tsx    ← Ability-driven custom roles
    │   └── night/RoleInfoDialog.tsx
    ├── DayPhase.tsx              ← Day discussion phase
    ├── VotingPhase.tsx           ← Player voting / elimination
    ├── HunterShotView.tsx        ← Hunter post-elimination action
    ├── GameOver.tsx              ← One sentence per winner (`games.werewolf.wins`) and restart
    └── PlayerRoles.tsx           ← Every player's role at the end, on one device and in the room (#2445)
```

**Players of the setup (#2645):** on one device the setup shows the player list all games share (`useLobbyPlayers({ shared: true })` in `WerewolfGame.tsx`, [persistence §1](persistence.md#1-keyvalue-srclibstoragets)), filled up to `MIN_PLAYERS` with default names. The engine gets the players with `START_GAME`; `RESET_GAME` empties them, and the setup shows the shared list again. `WEREWOLF_SETUP_PLAYERS`, its own list until #2645, is only read, while no shared list is stored.

**Role editor (#2202):** `RoleEditor` keeps no copy of the roles. Every saved role goes through `onSaveRoles` into the state and `werewolf-custom-roles` at once, so closing the editor never loses one; `logic/roleEdits.ts` lists the roles and leaves out built-in ones that are as delivered. Deleting a custom role and resetting a changed built-in one take effect at once too and ask first (`ConfirmDialog`). `RoleEditDialog` asks before a backdrop tap, Escape, back or Cancel drops changes.

**Role list of the setup (#2246):** `setup/RoleSelectionGrid` lists every role once: the built-in ones, a changed one in its place with its new name, then the custom ones. The base Werewolf has no checkbox, changed or not: `WerewolfCountStepper` sets its number, and `useWerewolfSetup` ignores a `WEREWOLF` left in the saved `enabledRoles`. It also ignores ids there that are neither built in nor in `customRoles` (#2245): a custom role deleted in the role editor has no checkbox any more, so it is neither counted nor dealt.

---

## 3. State Management

All game state is managed by a single **Redux-pattern reducer** in `src/games/werewolf/logic/gameReducer.ts`, exposed via React Context.

### 3.1 GameState Shape

```typescript
interface GameState {
  players: Player[]; // All players with roles and alive status
  phase: GamePhase; // Current game phase
  round: number; // Current round counter
  nightDecisions: NightDecision[]; // Actions of the last night, listed in the day's night summary
  nightTurn?: NightTurn; // One device: role called last at night, done or not
  nightActionLog: string[]; // Human-readable log for moderator
  winner: WinnerFaction | null; // Set when win condition is met
  enabledRoles: Role[]; // Roles active in this game
  customRoles: RoleDefinition[]; // User-defined custom roles
  pendingHunterIds: string[]; // Hunters awaiting their shot
  nextPhaseAfterShot: GamePhase | null;
}
```

### 3.2 Game Phase Flow

```mermaid
stateDiagram-v2
    [*] --> SETUP
    SETUP --> ROLE_REVEAL : START_GAME
    ROLE_REVEAL --> NIGHT : NEXT_PHASE
    NIGHT --> DAY : NEXT_PHASE (resolves night actions)
    DAY --> VOTING : NEXT_PHASE
    VOTING --> NIGHT : NEXT_PHASE (if no winner)
    VOTING --> HUNTER_SHOT : (if Hunter is eliminated)
    NIGHT --> HUNTER_SHOT : (if Hunter died at night)
    HUNTER_SHOT --> NIGHT : (after a shot in the vote)
    HUNTER_SHOT --> DAY : (after a shot at dawn)
    HUNTER_SHOT --> GAME_OVER : (win condition met by or after the shot)
    VOTING --> GAME_OVER : (win condition met)
    NIGHT --> GAME_OVER : (win condition met during night)
```

### 3.3 Night Calling Order and Action Resolution

On one device `GameState.nightTurn` keeps the role called last, whether its turn is done and which abilities a custom role has used (`NIGHT_TURN`; cleared at dawn and by `beginNight()`). It is saved with the game, so after a reload the night goes on with the role whose turn it was; a choice or a card on the screen that was not confirmed yet is lost and that turn starts over (#1403). Saves from before the field start the night with the first role. `getRoleOnTurn()` (`logic/nightRoles.ts`) names the role to show and asks `getNextNightRole()` for the next one: the first role in the current `getNightRolesToAct()` that comes after it in the calling order (`NIGHT_ROLE_ORDER`, then the custom roles; a built-in role edited in the role editor keeps its place and is called once). Never go by a position in that list: actions change it during the night (thief, infection, a heal removes the black werewolf's victim). A role keeps its turn until it is done. The thief gets the stolen role with fresh powers; `loverIds` stays with the person, on both sides of a couple (#1383).

Every night starts in `beginNight()` (`logic/deathResolution.ts`), after a skipped vote (`NEXT_PHASE`) as after a vote that killed somebody (`KILL_PLAYER`), with or without a hunter's shot. It opens the round and empties `nightDecisions`, `nightActionLog` and `nightTurn`, so the night summary of the next day lists only the last night (#1415). Clear state of the last night there, nowhere else.

Night actions are **collected during the NIGHT phase** and **resolved atomically** when `NEXT_PHASE` is dispatched to move to DAY. The witch may use both potions in the same night: her turn goes on while the other potion is left and has a target (`witchTurnGoesOn` in `logic/witch.ts`, one device and room, #1634); her own poison never counts as dying (`isDeadSoon`), so she cannot heal it. The resolution order is:

1. Guardian / Survivor protection is applied first. The Guardian may not protect the same player two nights in a row (`powerState.lastProtected`, `logic/guardian.ts`; `GuardianView` hides that player, the room refuses the move, #1641).
2. Werewolf KILL is applied (blocked if target is protected; protection does not stop the witch's poison).
3. Witch HEAL overrides a kill. Witch KILL is applied. When several players are dying, the witch picks whom to save; healing a host also saves the Dorfmatratze who sleeps there (#1635). Each potion works once per game: the engine (`nightActions/killActions.ts`) spends it on use, the poison also when the target is not at home.
4. Black Werewolf INFECT is applied.
5. Pyromaniac BURN is applied to all oiled targets.
6. Death cascade: Lovers die together.
7. Win conditions are evaluated after all deaths are resolved; a Hunter among the dead triggers the `HUNTER_SHOT` phase first where the shot can matter (section 4).

**Dorfmatratze:** a kill on her has no effect while she sleeps at another player's place. Two killers find her in their own bed, because a game with only one of them and her left would never end (`isInKillersBed` in `nightActions/killActions.ts`): the Ripper (#1643), and the White Werewolf with the pack's kill once no other wolf is alive (#2157).

**Black Cat (#1642):** `CURSE` sets `powerState.isCursed`; `VotingPhase` tells the narrator that this player has one extra vote against them (the vote itself is counted by hand on one device), and `beginNight()` lifts the curse.

---

## 4. Win Condition Logic (`utils.ts`)

`getWinningFaction()` evaluates after every player death. The first match wins. A hunter who dies shoots before the check, at night and in the vote; only a win of the Angel (vote only), the Villagers or Nobody ends the game without the shot (`shootsFirst` in `logic/deathResolution.ts`, #1384, #1406).

| Order | Faction            | Win condition                                              |
| ----- | ------------------ | ---------------------------------------------------------- |
| 1     | **Angel**          | The Angel is eliminated in the round 1 vote                |
| 2     | **Easter Bunny**   | Every living player holds an egg                           |
| 3     | **Nobody**         | No player is alive (`NOBODY`)                              |
| 4     | **Lovers**         | A couple from different camps are the last two alive       |
| 5     | **White Werewolf** | It is the only one alive                                   |
| 5     | **Ripper**         | He is the only one alive                                   |
| 6     | **Villagers**      | All werewolves and the Ripper are dead                     |
| 7     | **Werewolves**     | Werewolves ≥ others by count; suspended as described below |

- While a mixed couple lives, the pack needs every non-wolf dead, not just parity.
- While the White Werewolf or the Ripper (`LONERS`) lives, neither the village nor the pack wins. The two do not block each other: whoever is left alone wins, and with one other player left the game goes on (#1643).
- A loner and any other player are a couple from different camps. The Detective is told the same (`inSameCamp`): a loner shares a camp with nobody.
- Lovers of the same camp win with their camp.
- `SURVIVOR` and `PYROMANIAC` exist as `winner` values, but `getWinningFaction()` has no rule that returns them: both count as villagers and win with the village (an infected one with the pack). They are finished roles, so their names carry no status tag in any language (`logic/roleNames.test.ts`, #1720).

**Deals that are not decided at once** (`logic/setupRules.ts`, #1632, #1633): at least `MIN_PLAYERS` (4) players, and fewer werewolves than others; a stored werewolf count is cut to that when the table is smaller (`useWerewolfSetup`, one device and room). The Wolfdog is no werewolf at the start (`isWerewolfRole`), so it is dealt on top of the chosen number, but the setup refuses a table where its joining the pack would end the game.

---

## 5. Custom Role System

Custom roles are defined using the `RoleDefinition` interface:

```typescript
interface RoleDefinition {
  id: string; // Unique ID (UUID for custom roles)
  name: string; // Display name
  alignment: 'VILLAGER' | 'WEREWOLF' | 'NEUTRAL';
  abilities: Ability[]; // Night action definitions
  inheritsFrom?: string; // Base role ID to inherit behavior from
  isCustom: boolean;
}
```

**Names (#1636):** `roleLabel` (`logic/roleLabel.ts`) gives the name and text of a role, what was written in the role editor first; screens on one device use it instead of a locale key, also the setup with its info dialogs and the role editor's list (#2339), the hunter's shot and a single role that wins at the end (#2356; the camps, the lovers and nobody have a sentence of their own) and the list of all roles there (#2445). A changed built-in role is stored whole, with the English words of `DEFAULT_ROLES`: a name or text equal to those was not rewritten and is shown translated. The form of the role editor shows the same words (`withShownWords`), "Inherits from" included; on saving, `withStoredWords` turns a name or text that is still the translation back into the words of `DEFAULT_ROLES`, so a role saved as it was stays unmodified and a changed one follows the app's language (#2353).

**Night turn (#1637–#1639):** `CustomRoleNight` lists the abilities, `CustomAbilityView` plays one. `logic/abilityTargets.ts` says how many players an ability chooses (`CHOOSE_CAMP`, `BURN` and `PEEK` none, `LINK_LOVERS` and `COMPARE_CAMPS` two, `STEAL_ROLE` and `SLEEP` one, others as defined; the editor locks the field for the fixed ones) and builds the actions: one with `targetIds` for lovers, eggs, oil and the camp comparison, else one per target. `PROTECT` with 0 targets protects the acting player. `CHECK_ROLE`, `COMPARE_CAMPS` and `STEAL_ROLE` show their result before the action is sent. `CHOOSE_CAMP` and `STEAL_ROLE` apply to whoever has the acting role; `isWerewolf` reads `chosenCamp` for every role.

Custom roles are persisted via `storage` (`STORAGE_KEYS.WEREWOLF_CUSTOM_ROLES` = `werewolf-custom-roles`) and merged into `GameState.customRoles` on game start.

**Uses per game (#1404, #1416):** `Ability.usesPerGame` (set in `defaultRoles.ts`, changed in the role editor; missing or an empty field = no limit; changing an ability's type in the editor gives it the limit the built-in role has for the new type, or none) is enforced by `logic/abilityUses.ts`. `CustomRoleNight` sends the ability's position in `RoleDefinition.abilities` with the first `NIGHT_ACTION` of a use, so a use on several targets counts once; the reducer counts it in `powerState.abilityUses` of everyone with that role, and an ability with no use left is shown as used. A thief who steals the role starts at zero. Whoever holds the same role shares its uses (the highest count of all holders counts, so an infected newcomer does not refill the pack), and an infected player loses the counts of the old role. Games saved before the count open with nothing used. Unedited built-in roles keep their own flags (`hasHealPotion`, `protectionsLeft`, …).

---

## 6. Text-to-Speech (TTS) Integration

The `useTTS` hook in `src/games/werewolf/hooks/` provides narrator voice during the night phase. It:

- Uses the Web Speech API (`window.speechSynthesis`).
- Reads `narratorText` from each role's `RoleDefinition`.
- Queues speech utterances to play sequentially as each role's turn begins.
- Respects user settings (enable/disable TTS, voice selection).

What it says about deaths (`narrator.died_night`, `room.narrate_day`, `room.news_lovers`) has a singular and a plural form and joins the names with "and" / "und" (#2446); `narratorDeaths.test.tsx` checks the sentences with the real locale files.

---

## 6a. Party room (roles on own phones)

`WerewolfEntry.tsx` opens `WerewolfRoomGame.tsx` when the URL carries `?room=` (party picker, `launch=werewolf`), else the pass-and-play game. The rules behind the header item “Info” are `games.werewolf.room.help` in a room and `games.werewolf.help` on one device (#2182): the room's text leaves out roles that are not in `ROOM_ROLES`, so a change to those or to the win conditions concerns both.

- **Sync:** `useWerewolfRoom` → `useSealedPartyGame` → `SealedRoomPeer` (`src/modules/room-game/sealed/`, channel `werewolf-sealed_<room>`). The host keeps the only state; each device receives only its own view (`logic/werewolfRoomView.ts`): its role, its pack (wolves), its lover, its seer findings, and during its night turn the table without roles (the witch also sees the wolves' victim). Game over reveals every role.
- **Rules:** `logic/werewolfRoom.ts` wraps `GameState` and delegates to `gameReducer` (`START_GAME`, `NIGHT_ACTION`, `NEXT_PHASE`, `KILL_PLAYER`, `HUNTER_SHOT`). The room layer adds: role-card confirmation (`SEEN`; the last one starts night 1), the night order (`getNightRolesToAct` filtered to roles with phone turns) with one step per called role (the witch may act twice) (`NIGHT_ACTION` / `NIGHT_SKIP`, only from that role's living players), a pack vote for the wolves (each living wolf picks a victim or nobody and may change it; the kill happens once all picks match; after `PACK_VOTE_SECONDS` (60) the game device closes it with `END_PACK_VOTE` (timer set by `PACK_TIMER`, shown to the wolves via `packEndsAt`): most picks wins, a tie kills nobody; wolves see each other's picks in `RoomTurn.picks`, nobody else does), the day vote starts when more than half of the living players tapped ready (`READY`, toggles), votes on every living phone (most votes → `KILL_PLAYER`, a tie kills nobody), the hunter shooting from their own phone, and a win check at dawn. No player steers the game: `NEW_GAME` (after game over) is open to everyone; only setup (`SETUP`/`START`), the pack timer and skipping come from the game device, i.e. the party host.
- **Skipping a lost phone:** `SKIP_PLAYER` (`components/room/RoomSkip.tsx`). By day the host picks one of `view.waiting` (unread role card, not ready, no vote; a skipped voter abstains). At night `waiting` is empty and the host skips the current call without learning the role or player; a pack vote closes with the picks already made. A skipped hunter loses the shot.
- **Roles:** `ROOM_ROLES` = villager, werewolf, seer, witch, hunter, cupid, guardian, wise, angel. Other roles and custom roles stay pass-and-play only (their views read roles from the table or need more than one turn per night). The little girl does too (#1644): she peeks while the wolves choose and risks being caught, which needs everyone around one table; on phones there is nothing to peek at. A role enabled in the shared settings but not in `ROOM_ROLES` stays saved and is not dealt. Each special role is dealt at most once.
- **Narrator:** the host device speaks (`useTTS`): nightfall, each called role, the morning with the deaths, the vote, the hunter. With "this device only narrates" the host gets no role and shows the table (a TV or game master).
- **News (#1640):** `WerewolfRoomState.news` keeps the result of the last vote and the hunters' shots (`deaths`: the target, then the lovers who died with it; empty: nobody). Every view gets it; `RoomNewsList` shows it in the next phase (hunter's shot, night, day) and the narrator says the latest item. It is emptied when a vote starts and when the night ends.
- **Setup:** `components/room/RoomSetup.tsx` reuses `useWerewolfSetup` (with `allowedRoles`), `RoleSelectionGrid` (`only`) and `WerewolfCountStepper`; the settings are shared with pass-and-play (`WEREWOLF_SETTINGS`).

---

## 7. Development Rules for Werewolf

1. **All game logic goes in `logic/`**: Reducers, win conditions, and utility functions must be pure functions with no React or DOM dependencies — fully testable in isolation.
2. **Night actions are declarative**: Each role submits a `NightDecision` object; resolution logic is centralized in `gameReducer.ts`, not in individual role components.
3. **Custom roles inherit, not override**: New custom roles should declare `inheritsFrom` to reuse base role resolution logic and only override what's different.
