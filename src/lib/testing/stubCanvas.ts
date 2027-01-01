import { vi } from 'vitest';

/** A 2D context that draws nothing and records the calls; gradients and text sizes are stand-ins. */
function fakeContext() {
  const calls: string[] = [];
  const g = new Proxy({} as Record<string, unknown>, {
    get: (own, key: string) => {
      if (key in own) return own[key];
      return () => {
        calls.push(key);
        if (key === 'measureText') return { width: 10 };
        if (key.startsWith('create')) return { addColorStop: () => {} };
      };
    },
  });
  return { g, calls };
}

/**
 * Canvas and animation frames for tests of a drawing loop. `frames(n)` runs `n` animation frames,
 * 16 ms each, and returns what was drawn; `waiting()` says whether a loop asked for the next one.
 * Undo with `vi.unstubAllGlobals()` and `vi.restoreAllMocks()`.
 */
export function stubCanvas() {
  const { g, calls } = fakeContext();
  let now = 1000;
  let nextId = 1;
  let queue = new Map<number, FrameRequestCallback>();
  vi.spyOn(performance, 'now').mockImplementation(() => now);
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockImplementation(
    () => g as unknown as null,
  );
  vi.stubGlobal('requestAnimationFrame', (cb: FrameRequestCallback) => {
    queue.set(nextId, cb);
    return nextId++;
  });
  vi.stubGlobal('cancelAnimationFrame', (id: number) => void queue.delete(id));
  return {
    frames: (n: number) => {
      calls.length = 0;
      for (let i = 0; i < n; i++) {
        now += 16;
        const due = queue;
        queue = new Map();
        due.forEach((cb) => cb(now));
      }
      return [...calls];
    },
    waiting: () => queue.size > 0,
  };
}
