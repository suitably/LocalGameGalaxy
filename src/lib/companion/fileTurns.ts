/**
 * Below the browser's six connections per server: a request that waits in the browser for one looks
 * unanswered to `fetchInTime` and is given up (#2290).
 */
const PARALLEL_FILES = 4;

/** Runs at most `PARALLEL_FILES` of the tasks given to it at a time, the others in turn. */
export function fileTurns() {
  const waiting: (() => void)[] = [];
  let running = 0;
  return async <T>(task: () => Promise<T>): Promise<T> => {
    if (running < PARALLEL_FILES) running += 1;
    else await new Promise<void>((resolve) => waiting.push(resolve));
    try {
      return await task();
    } finally {
      const next = waiting.shift();
      if (next) next();
      else running -= 1;
    }
  };
}
