/** How a library is read into a new list while the current one stays in use. */
interface LibraryScanSteps<T> {
  /** Log prefix, e.g. `Scanner`. */
  name: string;
  /** Reads the whole library into a new list. */
  read: () => Promise<T[]>;
  /** The new list with everything at `paths` read again from the disk (gone: left out). */
  reread: (items: T[], paths: string[]) => Promise<T[]>;
  /** Puts the new list in place of the current one. */
  commit: (items: T[]) => void;
}

interface LibraryScan {
  /** True until the last scan asked for has ended, without a pause between two of them. */
  isScanning: () => boolean;
  /** Call it with every change of the current list, so that a running scan does not undo it. */
  noteChange: (path: string) => void;
  /**
   * Resolves once a scan that began after this call is done; rejects when it fails (the current list
   * stays). All calls during a scan share the one that follows it (#2272).
   */
  run: () => Promise<void>;
  /** Like `run`, but logs a failure: for scans nobody waits for. */
  runLogged: () => Promise<void>;
}

/**
 * A library scan that never undoes a newer change (#1298). Reading takes many awaits, and requests
 * change the current list meanwhile; what they changed is read again before the new list replaces it.
 */
export function createLibraryScan<T>({
  name,
  read,
  reread,
  commit,
}: LibraryScanSteps<T>): LibraryScan {
  let scanning = false;
  let current: Promise<void> = Promise.resolve();
  /** The scan after the running one, once somebody asked for it. */
  let next: Promise<void> | null = null;
  const changed = new Set<string>();

  const readAndCommit = async (): Promise<void> => {
    try {
      let items = await read();
      while (changed.size > 0) {
        const paths = [...changed];
        changed.clear();
        items = await reread(items, paths);
      }
      // no await between the last look at `changed` and this
      commit(items);
    } finally {
      scanning = false;
    }
  };

  const start = (): Promise<void> => {
    scanning = true;
    changed.clear();
    // in a later step, so that `current` is this scan when `read` starts
    current = Promise.resolve().then(readAndCommit);
    return current;
  };

  const startNext = (): Promise<void> => {
    next = null;
    return start();
  };

  const run = (): Promise<void> => {
    if (next) return next;
    if (!scanning) return start();
    next = current.then(startNext, startNext);
    return next;
  };

  const runLogged = (): Promise<void> =>
    run().catch((e: unknown) =>
      console.error(`[${name}] Scan failed:`, e instanceof Error ? e.message : e),
    );

  return {
    isScanning: () => scanning || next !== null,
    noteChange: (path) => {
      if (scanning) changed.add(path);
    },
    run,
    runLogged,
  };
}
