/**
 * Per-key in-process lock: calls with the same key run one after another, so a
 * read-check-write sequence (name taken? merge JSON, pick a free file name) cannot interleave
 * with another request for the same key. Different keys run in parallel.
 */
const tails = new Map<string, Promise<unknown>>();

export function withKeyLock<T>(key: string, fn: () => Promise<T>): Promise<T> {
  const previous = tails.get(key) ?? Promise.resolve();
  const run = previous.then(fn);
  const tail = run.catch(() => undefined);
  tails.set(key, tail);
  void tail.then(() => {
    if (tails.get(key) === tail) tails.delete(key);
  });
  return run;
}
