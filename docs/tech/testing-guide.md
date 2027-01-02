---
type: Howto
title: 'Testing guide'
description: 'Test runners (Vitest for src/, node --test for server/ and scripts/), where test files live, the node (non-DOM) test environment, mocking patterns, and what CI runs.'
tags: [testing, vitest, node-test, ci]
status: stable
generated:
  at: 2026-10-18T15:00:00+02:00
  by: claude-code
verified:
  by: claude-code
  at: 2026-10-18T00:00:00Z
  method: 'vite.config.ts test block, package.json scripts, find of *.test.* files; tests not executed in this audit'
sources:
  - 'vite.config.ts'
  - 'package.json'
  - 'server/package.json'
  - 'merged from: previous version of 2026-09-27'
---

# Testing Guide

This document outlines the testing strategy, frameworks, execution commands, and patterns for writing and maintaining tests in LocalGameGalaxy.

---

## 1. Testing Frameworks

The repository uses separate testing frameworks tailored for the frontend and the companion backend:

1. **Frontend (React Client)**: Powered by **Vitest**, a fast unit test runner integrated with Vite.
2. **Backend (Companion Server)**: Uses the **built-in Node.js Test Runner** (`node --test`), which provides native, zero-dependency testing capabilities.

---

## 2. Running Tests

### Running Frontend Tests

To run client-side tests once:

```bash
npm run test
```

To measure coverage (v8 provider, config in `vite.config.ts`, output in the git-ignored `coverage/`) and run the ratchet:

```bash
npm run test:coverage   # prints the text summary, writes coverage/coverage-summary.json
npm run check:coverage  # fails when coverage drops; `-- --update` raises it
```

The ratchet (`scripts/check-coverage.mjs`, comparison in `scripts/lib/coverage-ratchet.mjs`, baseline `scripts/coverage-baselines.json`) covers every `.ts` file in `src/lib/`, `src/modules/` and the `logic/` folders (no `.tsx`): a baselined file may not lose more than 2 percentage points of line coverage (baseline = whole percent, rounded down); a new file with at least 30 lines needs at least 60 % line coverage; increases pass; a baselined file that is gone from the report fails (for a moved file, rename its key). After adding tests, run `npm run test:coverage && npm run check:coverage -- --update` and commit the baseline: it only raises floors, adds new files and removes gone ones; `--update --allow-drop <file>` lowers one floor after a deliberate change, `--init` rewrites all. Generated word lists are excluded from measurement. A new file that no unit test can reach (a browser API) gets its low value as floor the same way; say why in the pull request. Coverage roughly doubles the Vitest time, so CI splits the run into three shards (job `test`) and merges their reports in the job "Coverage Ratchet"; both are required (#2611). For the same reason `test:coverage` gives each test 15 seconds instead of 5: tests that compute a lot timed out only there. It is not part of the Husky hooks.

To run client-side tests in watch mode (interactive development):

```bash
npx vitest
```

### Running Backend Tests

To run companion server tests:

```bash
cd server
npm run test
```

---

## 3. Where tests live

| Suite            | Pattern                                                                                                                                                                                     | Runner                                               | Command                                  |
| ---------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------- | ---------------------------------------- |
| Frontend         | `src/**/*.{test,spec}.{ts,tsx}` (62 files), co-located, e.g. `src/games/werewolf/logic/utils.test.ts`, `src/modules/sync/MqttMailboxService.test.ts`, `src/games/tabletop/logic/__tests__/` | Vitest (config in `vite.config.ts` → `test.include`) | `npm test`                               |
| Server           | `server/test/*.test.js` (`config_and_cors`, `media_and_streaming`, `tabletop_plugin`) — run against the **built** `dist/`                                                                   | `node --test`                                        | `cd server && npm run build && npm test` |
| Pipeline scripts | `scripts/pipeline/*.test.cjs`, `scripts/lib/*.test.mjs`                                                                                                                                     | `node --test`                                        | `npm run test:scripts`                   |

Vitest runs in the default **node** environment. A test that renders starts with `// @vitest-environment happy-dom` and uses the helpers in `src/lib/testing/` (`mountForTests()`, `realTexts()`).

The hygiene check rejects committed `.only(` tests.

### No connections, any order (#2610)

`src/lib/testing/setup.ts` runs before every test file (`test.setupFiles`):

- **Every TCP connection is refused** (`closedNetwork.ts`), and the test that opened it fails with `"<test>" tried to open <host>:<port>`, even when the code under test swallows the error. Mock `fetch` or the API module. `localhost:3000` is the page address of happy-dom and the default address of the companion server, so a relative URL and a companion request both end there. A test with a server of its own calls `allowLocalPort(port)`.
- **`lib/i18n.ts` starts without HTTP** and is done when its import is. `t()` answers with the keys; `await realTexts('de')` sets the app's real texts. A test of the loading itself calls `vi.unmock('i18next-http-backend')` and stubs `fetch`.

CI runs the tests of each file in random order. The seed is in the first lines of the log; the same order again: `npx vitest run <file> --sequence.shuffle.tests --sequence.seed=<seed>`.

## 4. Mocking External and Browser APIs

Since LocalGameGalaxy relies on hardware-level APIs (WebRTC, Web Audio, IndexedDB), tests must mock these interfaces to run successfully in headless/CI environments.

### A. Mocking Dexie / IndexedDB

For Dexie/IndexedDB, use a mock in-memory database or stub Dexie hooks.

```typescript
import { vi } from 'vitest';

// Mocking Dexie Database
vi.mock('../db', () => ({
  db: {
    songs: {
      toArray: vi.fn().mockResolvedValue([]),
      add: vi.fn(),
    },
  },
}));
```

### B. Mocking WebRTC (`RtcPeer`)

Mock connection states and data channels:

```typescript
class MockPeer {
  on = vi.fn();
  send = vi.fn();
  destroy = vi.fn();
}

vi.mock('@thaunknown/simple-peer/lite.js', () => ({
  default: MockPeer,
}));
```

### C. Mocking Web Audio API

```typescript
beforeAll(() => {
  global.AudioContext = vi.fn().mockImplementation(() => ({
    createOscillator: vi.fn().mockReturnValue({
      connect: vi.fn(),
      start: vi.fn(),
      stop: vi.fn(),
    }),
    destination: {},
  }));
});
```

---

## 5. Test Categorization

- **Unit Tests**: Focus on pure functions (e.g., UltraStar lyrics parser, Werewolf game state reducers, scoring algorithms).
- **Integration Tests**: Focus on component rendering, state changes across multiple views, and synchronization messages.
- **Manual Verification**: Since WebRTC relies on local network devices, manual testing using multiple browsers/phones remains a critical verification step. Describe the manual test steps and their results in the PR description.
