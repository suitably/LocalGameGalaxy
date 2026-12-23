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
  isScanning: () => boolean;
  /** Call it with every change of the current list, so that a running scan does not undo it. */
  noteChange: (path: string) => void;
  /** One scan; rejects when it fails (the current list stays). Asked for during a scan: runs after it. */
  run: () => Promise<void>;
  /** Like `run`, but logs a failure: for scans nobody waits for. */
  runLogged: () => Promise<void>;
}

const FOLLOW_UP_DELAY_MS = 500;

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
  let requestedWhileBusy = false;
  const changed = new Set<string>();

  const run = async (): Promise<void> => {
    if (scanning) {
      requestedWhileBusy = true;
      return;
    }
    scanning = true;
    changed.clear();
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
      if (requestedWhileBusy) {
        requestedWhileBusy = false;
        setTimeout(runLogged, FOLLOW_UP_DELAY_MS);
      }
    }
  };

  const runLogged = (): Promise<void> =>
    run().catch((e: unknown) =>
      console.error(`[${name}] Scan failed:`, e instanceof Error ? e.message : e),
    );

  return {
    isScanning: () => scanning,
    noteChange: (path) => {
      if (scanning) changed.add(path);
    },
    run,
    runLogged,
  };
}
