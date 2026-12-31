---
type: Report
title: 'UI unification and phone/desktop audit 2026-12-19'
description: 'Cross-game audit of UI building blocks, hooks and helpers that exist more than once, plus phone and desktop best-practice gaps left after the 2026-11-16 UI/UX audit; ranked findings with the shared piece to build and the PR order.'
tags: [ui, duplication, reuse, responsive, touch, dialogs, audit]
status: draft
generated:
  at: 2026-12-19T12:00:00+01:00
  by: claude-code
verified:
  by: claude-code
  at: 2026-12-19T00:00:00Z
  method: 'Three read-only audit agents (grep counts over src plus reading the cited lines); the orchestrator spot-checked the dialog header sites and src/lib/theme.ts. Site lists marked "grep only" were matched by pattern and not read one by one. Nothing was measured in a browser.'
sources:
  - 'src/components/common/'
  - 'src/lib/theme.ts'
  - 'src/lib/touchTarget.ts'
  - 'src/components/Layout/GameLayout.tsx'
  - 'src/modules/sharing/useShareOrCopy.ts'
  - 'docs/reports/2026-11-16-ui-ux-audit.md'
---

# UI unification and phone/desktop audit 2026-12-19

Scope: what was built more than once across `src/games`, `src/components`, `src/modules`, `src/features`, and which phone or desktop rules of [DESIGN.md](../../DESIGN.md) and [styling.md](../tech/styling.md) the code still breaks. Follow-up of the [2026-11-16 UI/UX audit](2026-11-16-ui-ux-audit.md) and the [2026-11-23 code audit (#839)](https://github.com/suitably/LocalGameGalaxy/issues/839). Progress is tracked in the GitHub tracking issue that links this report, not here.

## What is already in good shape

- `ConfirmDialog` (29 import sites), `EmptyState` / `ErrorState` / `ListSkeleton` (23), `shuffle`, `useWakeLock`, `PartyRoomScoreboard`, pass-and-play handover, `secureRandom` / `uuid` are reused; no second implementation found.
- Theme enforces 48 px touch targets for `IconButton`, `Button`, `ToggleButton`, `Tab`, inputs, and a global focus ring (`src/lib/theme.ts`).
- jscpd duplication is far below the limit: the duplicates below are **structural** (same concept, different code), which jscpd does not see.

## A. Duplicated UI building blocks

| #   | Concept                                                    | Sites | Shared piece (new unless noted)                                                                                               | Effort | Risk   |
| --- | ---------------------------------------------------------- | ----- | ----------------------------------------------------------------------------------------------------------------------------- | ------ | ------ |
| A1  | Dialog header: icon + title + close X                      | ~15+  | `src/components/common/DialogTitleBar.tsx`                                                                                    | S–M    | low    |
| A2  | Centred loading spinner without accessible name            | ~25   | `src/components/common/LoadingState.tsx`                                                                                      | S      | low    |
| A3  | Share link block: QR + URL + copy button + "copied" state  | 7–8   | `ShareLinkBlock` in `src/modules/sharing`, on top of `useShareOrCopy`                                                         | M      | low    |
| A4  | Raw `navigator.clipboard.writeText` + own "copied" timer   | ~15   | `useCopyToClipboard` (timer cleared on unmount, failure handled, one `COPIED_FEEDBACK_MS`)                                    | S      | low    |
| A5  | Rules / help / info dialog per game                        | 7     | `InfoDialog` in `src/components/common` built on A1; compare the two `GameInfoDialog.tsx` first                               | S–M    | low    |
| A6  | Bottom sheet / drawer with header bar and close X          | 5     | `SheetFrame` in `src/components/common`; migrate `GameSettingsSheet` last                                                     | M      | medium |
| A7  | Number stepper (− value +)                                 | ~7    | `src/components/common/NumberStepper.tsx` (3 sites read, rest grep only)                                                      | S–M    | low    |
| A8  | Winner / game-over banner (trophy, title, winner, ranking) | 9     | `GameOverBanner` + `RankedPlayerList` in `src/components/games`, slots for per-game visuals                                   | M      | medium |
| A9  | Snackbar / toast with own open state and duration          | 6     | `NotificationProvider` + `useNotify()` mounted once in the app shell                                                          | M      | medium |
| A10 | Inline empty text instead of `EmptyState` (Melodiq)        | 6     | existing `EmptyState`                                                                                                         | S      | low    |
| A11 | Page container hand-rolled per game                        | 5     | existing `GameLayout`, with size presets (`narrow` / `board` / `wide`); Imposter and Whisperword have no max width on desktop | M      | medium |

## B. Duplicated hooks and helpers

| #   | Concept                                          | Sites | Shared piece                                                                                | Effort | Risk       |
| --- | ------------------------------------------------ | ----- | ------------------------------------------------------------------------------------------- | ------ | ---------- |
| B1  | `m:ss` / `mm:ss` / `h:mm:ss` formatting          | 8     | `src/lib/utils/formatClock.ts`                                                              | S      | low        |
| B2  | Biased shuffle `sort(() => Math.random() - 0.5)` | 2     | existing `src/lib/utils/shuffle.ts` (correctness fix)                                       | S      | low        |
| B3  | Countdown / ticking hooks                        | 6     | `src/hooks/useNow.ts` + `useCountdownTo(endsAt)`; a separate pausable relative countdown    | M      | medium     |
| B4  | Sort by score descending, tie handling differs   | 8     | `src/lib/utils/ranking.ts` (`rankByScore`), non-mutating                                    | S      | low        |
| B5  | `navigator.vibrate` with differing guards        | 4     | `src/lib/haptics.ts`                                                                        | S      | low        |
| B6  | `Math.random().toString(36)` ids                 | 13    | `makeId(prefix)` next to `src/lib/uuid.ts`; persisted id formats must stay                  | S      | low–medium |
| B7  | `clamp`                                          | 8     | `src/lib/utils/math.ts`                                                                     | S      | very low   |
| B8  | Breakpoint queries: 26 `useMediaQuery`, 6+ forms | 26    | `src/hooks/useBreakpoint.ts` (`useIsPhone`, `useIsDesktop`, `useIsCoarsePointer`) + ratchet | M      | low        |

## C. Phone and desktop best practice

| #   | Rule                                                        | Evidence                                                                                                               | Fix                                                                                                        | Effort |
| --- | ----------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------- | ------ |
| C1  | `100dvh`, never `100vh`; no `100vw` on block elements       | 7 × `100vh` in Melodiq session / TV / YouTube background; 3 × `100vw` (`MainLayout.tsx`, Melodiq)                      | replace, add a per-file ratchet in `check:architecture`                                                    | S      |
| C2  | Dialogs fit a phone                                         | 77 `<Dialog>`; 21 without `maxWidth` or `fullScreen`; only 8 files use `fullScreen`; theme sets radius only            | theme: phone paper margin and `100dvh` max height; `ResponsiveDialog` (full screen on xs) for long content | S–M    |
| C3  | Dialog actions: primary last, stacked full-width on a phone | 70 files with `<DialogActions>`, no theme override (DESIGN.md §"dialogs")                                              | theme `MuiDialogActions` override; spot-check action order                                                 | S      |
| C4  | Touch targets ≥ 48 px                                       | `minHeight: 36` overrides: `NotificationSettingsButton.tsx:25`, `SetupOneLinerTab.tsx:54,59`, `SharePlayerRow.tsx:126` | delete the overrides; run `scripts/measure-touch-targets.cjs` in CI or add a grep ratchet                  | S–M    |
| C5  | No sticky hover on touch                                    | 63 `:hover` rules in `sx`, one `@media (hover: hover)` guard                                                           | guard non-MUI hover styles; document in styling.md                                                         | S      |
| C6  | Bottom safe area on fixed / sticky bars                     | `SessionStage.tsx:59` and four full-bleed layers have `bottom: 0` without `safe-area-inset-bottom`                     | verify each; shared `safeBottom` helper in `src/lib`                                                       | S      |
| C7  | No double-tap zoom delay                                    | `touch-action` set on boards only                                                                                      | `touch-action: manipulation` for buttons in the CssBaseline override                                       | S      |
| C8  | iOS input zoom                                              | inputs floored by height, not font size                                                                                | `MuiInputBase` input font size ≥ 16 px on xs (low priority: Android-first)                                 | S      |
| C9  | Viewport maths via `window.innerHeight` (tabletop)          | 5 sites with different magic numbers                                                                                   | one `useDockBounds` hook using `visualViewport`                                                            | S      |
| C10 | Keyboard access for `role="button"`                         | 6 sites; check `LatencyDialog.tsx:90`, `useMelodiqNotesHeader.tsx:47` for `tabIndex` and `onKeyDown`                   | fix the sites that lack them                                                                               | S      |

Closed without action: fixed pixel widths (all clamped with `maxWidth`), clickable `Box` without semantics (none found), a second QR scanner (none).

## Not audited

Player chips and avatars, colour pickers, lobby footers, join-by-code forms, dice (`Die3D` vs. the Knister / Qwixx / Kniffel dice), handover screens of Imposter / Werewolf / Whisperword, the 91 `<Alert>` usages. These need a second pass.

## Order

1. Low-risk shared pieces, one PR each, in parallel where files do not overlap: A1, A2, B1, B2, C1.
2. A4 → A3, B8, B3, A7, A11, C2 + C3 + C7 (theme), C4.
3. On top of A1: A5, A6. Then B4, B5, B6, A10.
4. Higher risk, each as its own issue: A8, A9, the second audit pass.

Layer note: `src/modules` sits below `src/components` and cannot import `DialogTitleBar` or `LoadingState`; module dialogs stay as they are until a lower-layer home for UI primitives is decided.
