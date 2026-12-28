/** A server that takes every connection and never answers (#2267), as a stand-in for `fetch`. */
import { vi } from 'vitest';

/** Rejects only when the caller gives up, as the real `fetch` does. */
export const silentServer = () =>
  vi.fn<typeof fetch>(
    (_url, init) =>
      new Promise((_resolve, reject) => {
        init?.signal?.addEventListener('abort', () => reject(init.signal?.reason));
      }),
  );
