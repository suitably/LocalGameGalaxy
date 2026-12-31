---
type: Styling Guide
title: Styling, Theme & Multi-Device Layout Architecture
description: MUI theming conventions, palette tokens, Capacitor safe area insets, and responsive layout guidelines.
resource: src/lib/theme.ts
tags: [styling, mui, theme, css, mobile, capacitor]
status: stable
generated:
  at: 2026-09-27T10:00:00Z
  by: previous-agent
verified:
  by: claude-code
  at: 2026-12-19T00:00:00Z
  method: '2026-10-23: §1 and §6 checked against src/lib/theme.ts, src/index.css, index.html and package.json'
---

# Styling, Theme & Multi-Device Layout Architecture

---

## 1. UI Framework & Theming

LocalGameGalaxy uses **Material UI (MUI) v7** for all UI components and theming.

- The global theme is defined in `src/lib/theme.ts`; button and form-control overrides (colours, fills, touch targets) live in `src/lib/themeControls.ts`, those of toggle groups in `src/lib/themeToggle.ts` (the chosen option is filled with `primary.main`; a group sets no colours of its own).
- Dark and light mode: `src/lib/theme.ts` builds `appTheme` with MUI `colorSchemes` (`dark` + `light`, no CSS variables) from `darkTokens` / `lightTokens` in `src/lib/themeTokens.ts`; the `piece` palette is `theme.palette.piece`. `ColorModeProvider` (`src/context/ColorModeProvider.tsx`) picks the scheme from the user setting `STORAGE_KEYS.COLOR_MODE` (`system` default / `dark` / `light`, `src/lib/colorMode.ts`, Settings → General → Appearance); MUI's own `mui-mode` storage is disabled (`storageManager={null}`). TV views use `TvThemeProvider` (dark-only `baseTheme`) and stay dark. See [DESIGN.md](../../DESIGN.md) §9.
- Before the app mounts, `src/index.css` paints `bg.canvas` by `prefers-color-scheme`, and `public/color-mode.js` (loaded from `index.html`, a file because of the Content-Security-Policy) applies a stored light or dark setting.
- `src/index.css` also sets the CSS `color-scheme` by the same rules (system, then `data-color-mode`, which `ColorModeProvider` keeps on the active mode), so scroll bars and the arrows of number fields match the page; `light` in print. Set it only on `html`: `body` inherits it, and a value on `body` would override the `dark` that `TvThemeProvider` puts on `html`.
- Primary-coloured text, icons and thin parts use `primary.text` (`theme.palette.primary.text`, sx `'primary.text'`); `primary.main` (sun-yellow) is the fill colour and is unreadable on paper. Theme overrides already map `Typography`/`SvgIcon` `color="primary"`, text/outlined buttons, links, outlined chips (label and X) and selected tabs.
- Text and icons in an `Avatar` are ink in both modes (theme override, #2368), which fits `primary.main` and every `piece` colour; an avatar on a neutral fill such as `action.selected` sets `color: 'text.primary'` itself. Component tests measure contrast with `renderInMode` (or `renderLight`) and `contrastOf` from `src/lib/testing/lightContrast.tsx`; `opacity` of the element and its parents counts.
- Text and marks a player needs are never made faint with `opacity`: it fades the ink together with the fill (#2370). Use `text.secondary`, regular weight or a paler fill; on a piece colour, an empty box takes `outline` of `getRowTone` (Color Rows).
- The icon of a `Chip` has the colour of the chip's text: MUI's own rule outranks `sx` on the icon, so set `'& .MuiChip-icon': { color: … }` in the `sx` of the chip. `sx` does not resolve a token with `!important` behind it (`'primary.text !important'` is dropped, #2396).
- The visual system (colors, type, spacing, radius, components) is defined in [DESIGN.md](../../DESIGN.md). Dark tokens, fonts and logo are implemented; the remaining migration order is in DESIGN.md §10.
- Theme tokens (colors, typography, spacing) are accessed via `theme.palette.*` — **never hardcode hex color values**.

---

## 2. Styling Conventions

| Approach                                   | When to Use                                                          |
| ------------------------------------------ | -------------------------------------------------------------------- |
| **`sx` prop**                              | Small, one-off layout adjustments (padding, flex alignment, margins) |
| **`styled()` from `@mui/material/styles`** | Complex, reusable styled components requiring clean DOM              |
| **CSS Variables**                          | Safe area insets, dynamic values from Capacitor plugins              |
| **Global CSS** (rare)                      | Root-level resets only (`index.css`)                                 |

**Do not** use Tailwind CSS, plain CSS files per component, or hardcoded inline style objects for layout.

### Hover styles

Never write `'&:hover'` in `sx` or a theme override: touch browsers keep `:hover` after a tap. Spread `onHover(...)` from `src/lib/hover.ts`, which puts the rule inside `@media (hover: hover)`.

```ts
sx={{ color: 'text.secondary', ...onHover({ color: 'text.primary' }) }}
// MUI control with a custom base: repeat the base as the touch "resting" style
sx={{ bgcolor: 'primary.main', ...onHover({ bgcolor: 'primary.dark' }, { bgcolor: 'primary.main' }) }}
// descendant selector: third argument
...onHover({ borderColor: 'secondary.main' }, undefined, ' fieldset')
```

The second argument is needed where MUI has its own touch hover rule that would beat a custom base after a tap: `IconButton` (background), `ListItemButton`, `ToggleButton`, clickable `Chip`, `OutlinedInput` border and the shadow of a `Button`. Review-only: no check enforces this.

### Contrast themes

With a contrast theme of the system (`forced-colors: active`) the browser replaces every background and most text colours, so what is shown by a fill alone is lost (#2279, #2328). `src/lib/themeForcedColors.ts`, part of the global baseline in `src/lib/theme.ts`, paints what is chosen in the system colours `Highlight` / `HighlightText`:

- MUI controls with `selected` (`ToggleButton`, `ListItemButton`, `MenuItem`, `Tab`, `TableRow`): nothing to do.
- A `Button` or `Chip` that shows a choice by `variant` or `color`: set `aria-pressed` (or `aria-checked` / `aria-selected` with the matching role). The rule reads that state, and screen readers do too. Not on a button whose label already changes with the state, and not on plain action buttons.
- Anything else (a cell, a card): an outline or border in a system colour inside `[FORCED_COLORS]: { … }`, as in `SudokuGrid.tsx`. An `SvgIcon` keeps its own colour there; give it a system colour if that colour only fits a fill that is gone.

The same rules draw the parts that are nothing but a fill; nothing to do for them:

- `Slider`: rail and thumb in `ButtonText`, track in `Highlight`, disabled in `GrayText`. `LinearProgress`: bar in `Highlight`, frame in `CanvasText`.
- Contained `Button` and `Fab`: a 2px outline inside the edge, heavier than the 1px border of a secondary button; the focus ring takes its place.
- `Dialog`, `Popover` and `Menu`: a 1px outline.

Where the colour is the content (a swatch, a die, a row of Color Rows, the board of the Game Table, the plate of a game icon, a level meter), spread `...KEEP_COLORS` into its `sx`: it and everything in it keep their own colours, and a border, outline or focus ring it has takes `CanvasText`. Everything in it must then be readable on the fill without a system colour. Seat colours and the preview of a Color Rows sheet do the same (#2335).

A playing card outside the board takes `KEEP_CARD_COLORS`: also a double edge, black and `CanvasText`, so white cards of an overlapping hand stay apart on a dark page and have an edge on a light one.

A state that only a colour tells (whose turn it is in `SeatBadges.tsx`, today's bar in `WordleStatsModal.tsx`) needs a second mark inside `[FORCED_COLORS]`, such as an outline in `Highlight` or a thicker one.

An image keeps its colours while the page takes those of the system, so a picture made for one colour mode follows `prefers-color-scheme` there, not the mode of the app: `NexumiaBanner.tsx`.

Check with Playwright `newContext({ forcedColors: 'active', colorScheme })`, light and dark; `scripts/e2e/forcedColors.mjs` does it in the browser smoke test.

---

## 3. Multi-Device Layout

The app renders across three distinct device contexts:

| Device             | Screen                               | Layout Strategy                    |
| ------------------ | ------------------------------------ | ---------------------------------- |
| **Host PC/Laptop** | Desktop browser, wide viewport       | Standard MUI responsive grid       |
| **Phone Client**   | Smartphone portrait (360–430px wide) | Mobile-first, full-height `100dvh` |
| **TV Mode**        | Large display (1080p+), landscape    | Full-bleed canvas overlays         |

Use `useIsPhone()` (`theme.breakpoints.down('sm')`, < 600px) or `useIsDesktop()` (`up('md')`, ≥ 900px) from `src/hooks/useBreakpoint.ts` to conditionally render mobile vs desktop layouts; do not call MUI `useMediaQuery` directly (ratchet `scripts/media-query-baselines.json`).

A game with one square board and its controls (Sudoku, Word Guess) takes its layout from `useBoardLayout()` in the same file: `sideways` on a phone held sideways (landscape, ≤ 500px high), `beside` in a landscape window at least 720px wide and at most 900px high (laptops), else `stacked`. In the first two the controls stand beside the board, so the board takes the height of the window instead of what the controls leave of it (#2276). `useIsShortLandscape()` alone answers only the phone question.

---

## 4. Capacitor Edge-to-Edge & Safe Areas

On Android API 35+, the WebView extends **under** the system status bar and navigation bar. Without safe area handling, content will be hidden behind system UI.

### Required CSS Pattern

Apply to root layout containers and any full-screen overlays:

```css
/* In MainLayout or root container */
padding-top: var(--safe-area-inset-top, env(safe-area-inset-top, 0px));
padding-bottom: var(--safe-area-inset-bottom, env(safe-area-inset-bottom, 0px));
```

CSS variables are provided by `capacitor-plugin-safe-area` and injected into the document root at runtime. `MainActivity` calls `EdgeToEdge.enable` on Android 15+ only (older versions keep the `StatusBar` settings) and Capacitor's built-in `SystemBars` runs with `insetsHandling: 'css'` (`capacitor.config.ts`), so keep both when changing insets.

In `sx` and inline styles use the helpers from `src/lib/safeArea.ts` instead of spelling the string out: `SAFE_TOP`, `SAFE_BOTTOM`, `SAFE_LEFT`, `SAFE_RIGHT`, `safeTop(min)` / `safeBottom(min)` (`max(min, inset)`) and `safeBottomPlus(extra)` (`calc(extra + inset)`). The variables default to `env(safe-area-inset-*, 0px)` on `:root` (`src/index.css`), so on the web the result equals plain `env()`; on Android the plugin overrides them. `src/lib/theme.ts` (dialog papers) and `.css` files still spell the string out.

---

## 5. Mobile Web Native Feel

Apply these CSS rules globally in `index.css` or the root layout to prevent default mobile browser behaviors that feel unnatural in an app context:

```css
/* Prevent text selection on tap (except in inputs) */
* {
  user-select: none;
  -webkit-touch-callout: none;
}
input,
textarea {
  user-select: auto;
}

/* Disable gray flash on tap */
* {
  -webkit-tap-highlight-color: transparent;
}

/* Prevent pull-to-refresh */
body {
  overscroll-behavior-y: contain;
}
```

Pinch-zoom stays enabled app-wide (WCAG, #512). Game surfaces with their own gestures set `touch-action: none` on their root (tabletop board, drawing canvases, Melodiq Notes stage/pult); tap-only controllers (dice, Qwixx, Knister, tabletop controller) use `touch-action: manipulation` to drop double-tap zoom.

A dialog that starts with a labelled field needs `sx={{ pt: 1 }}` on the element around its fields (or `mt: 1` on the field): the label floats above the field, and MUI removes the top padding of a `DialogContent` that follows a title, so the label was cut in half (#2391). `pt` on the `DialogContent` itself has no effect there, MUI's rule is more specific. `dividers` keep the padding. Tests: `spaceAboveLabel` (`src/lib/testing/`).

Sliders in pages and dialogs that scroll are `ScrollSafeSlider` (`src/components/common/`, also inside `SettingSlider`), not MUI's `Slider`: MUI sets `touch-action: none` and changes the value on `touchstart`, so a swipe over it changed a setting instead of scrolling. `ScrollSafeSlider` uses `pan-y pinch-zoom` and holds the touch back until the finger moves sideways or lifts in place (#2207).

```css
/* Use dynamic viewport height (avoids mobile browser bar issues) */
.full-height {
  height: 100dvh;
}
```

---

## 6. Typography

Fonts are self-hosted via `@fontsource-variable/figtree` (text, `theme.typography.fontFamily`) and `@fontsource-variable/bricolage-grotesque` (opsz axis; `h1`–`h4`), imported in `src/main.tsx` and precached by the service worker. Scale and rules: [DESIGN.md](../../DESIGN.md) §3.

Browsers do not let a `<button>` inherit the font. The theme gives `MuiButtonBase` `fontFamily: 'inherit'`, so a bare `ButtonBase` shows the font around it (#2367); a `Box` or `Paper` with `component="button"` has to set `font` or `fontFamily` itself. The suits on playing cards are the one exception to the two families: Figtree has no ♠♥♦♣, so `PlayingCard.tsx` takes them from Arial, which has all four. Checked by `scripts/e2e/gameFonts.mjs`.

## 7. Setup screens: column and primary action

The start screen of a game is wrapped in `SetupLayout` (`src/components/Layout/SetupLayout.tsx`). It scrolls and owns the width, the distance below the header and the gap between the parts ([DESIGN.md](../../DESIGN.md) §4), so the parts set no `maxWidth`, outer padding or margin; a setup component returns a fragment and each of its children is one part. `scripts/e2e/setupScreens.mjs` measures the start screens and two settings pages; a new game with a setup screen gets a line there (#2377). The room setups (Imposter, Werewolf, card games) use the same layout but are not measured: they need a second device.

Setup and lobby screens render their "start game" button with `StartGameBar` (`src/components/games/StartGameBar.tsx`). It is sticky at the bottom of the scroll container, so it stays reachable on phones with long player lists. Keep it a direct child of `SetupLayout` or the screen's root element (sticky is bounded by its parent). The viewport safe area is already padded by `MainLayout`; the bar only adds `max(8px, safe-area)` itself. It sets `scroll-padding-bottom` on the scroll box around it (`useBarScrollPadding.ts`), so the browser scrolls a focused control above the bar and not behind it (WCAG 2.4.11, #2212).

The shadow on its upper edge means "the page goes on behind the bar" and is there only while that is so (#2382): `useContentBehindBar.ts` watches an empty marker right before the bar with an `IntersectionObserver`. The marker takes no room, also in a parent with `gap`. Checked by `scripts/e2e/startBarShadow.mjs`.

---

## 8. Printing

On screen the page is one viewport high and scrolls inside; the `@media print` block in `src/index.css` lets it flow over several sheets (#1670).

- Boxes that limit the height of the page frame (`MainLayout`, `KeepAliveGames`) carry `data-print-flow`. A new full-height box around a page needs it too.
- Header, toasts, floating buttons and dialog actions are not printed. An open dialog or sheet is printed instead of the page behind it.
- `ColorModeProvider` switches to the light scheme between `beforeprint` and `afterprint`. TV views stay dark.
- Every `useMediaQuery` (also `useIsPhone`, `useIsDesktop`, `useBoardLayout`) keeps the answer of the window between `beforeprint` and `afterprint` (`src/lib/printStableMedia.ts`, set for all themes in `src/lib/theme.ts`, #2280). Paper is narrower than most windows, and the browser counts the pages before React can rebuild the page: a layout that got longer then lost its end. So a layout chosen in JavaScript is printed as on screen; CSS breakpoints (`sx`) follow the paper. Where that layout does not fit about 700 px or scrolls in a box, change it for paper in CSS, which the browser applies before it counts: `data-print-flow` stacks the columns and lifts height limits (Five Dice, Dice Grid, Color Rows), or `'@media print'` in `sx` (Sudoku).
