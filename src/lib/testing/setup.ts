/** Runs before every test file (`test.setupFiles` in `vite.config.ts`). */
import { vi } from 'vitest';
import { closeNetwork } from './closedNetwork';

closeNetwork();

/**
 * `lib/i18n.ts` starts without a request, and is done when its import is: a start that still runs
 * would set the language back under a test that chose its own. `t()` answers with the keys; a test
 * that reads texts calls `realTexts()`.
 */
vi.mock('i18next-http-backend', () => ({
  default: {
    type: 'backend',
    init: (_services: unknown, _backend: unknown, options: { initAsync?: boolean }) => {
      options.initAsync = false;
    },
    read: (_lng: string, _ns: string, done: (error: null, texts: object) => void) => done(null, {}),
  },
}));
