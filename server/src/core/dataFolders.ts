import fs from 'node:fs';
import path from 'node:path';

/** What a data folder holds; the client words its warning by kind. */
export type DataFolderKind =
  'library' | 'download' | 'notes' | 'tabletop' | 'models' | 'config' | 'drawpot';

export interface DataFolder {
  kind: DataFolderKind;
  path: string;
}

export interface MountEntry {
  mountPoint: string;
  fsType: string;
}

/** File systems that live in memory or in the kernel: data there is gone with the container. */
const EPHEMERAL_FS_TYPES = new Set(['tmpfs', 'proc', 'sysfs', 'devtmpfs', 'devpts', 'mqueue']);

/** `/proc/self/mountinfo` escapes space, tab, newline and backslash as octal (`\040`). */
const unescapeMountPath = (value: string): string =>
  value.replace(/\\([0-7]{3})/g, (_, octal: string) => String.fromCharCode(parseInt(octal, 8)));

/** Mount point (field 5) and file system type (first field after ` - `) of each mountinfo line. */
export function parseMountInfo(text: string): MountEntry[] {
  const entries: MountEntry[] = [];
  for (const line of text.split('\n')) {
    const [left, right] = line.split(' - ');
    const fields = left?.trim().split(' ') ?? [];
    if (fields.length < 5 || !right) continue;
    entries.push({ mountPoint: unescapeMountPath(fields[4]), fsType: right.split(' ')[0] });
  }
  return entries;
}

const isInside = (dir: string, mountPoint: string): boolean =>
  mountPoint === '/' || dir === mountPoint || dir.startsWith(`${mountPoint}/`);

/** The mount that holds `dir`: the deepest mount point containing it (later lines win ties). */
export function findMount(dir: string, mounts: MountEntry[]): MountEntry | null {
  let best: MountEntry | null = null;
  for (const mount of mounts) {
    if (!isInside(dir, mount.mountPoint)) continue;
    if (!best || mount.mountPoint.length >= best.mountPoint.length) best = mount;
  }
  return best;
}

/** Whether data written to `dir` outlives the container: it lies on a volume or bind mount. */
export function isOnPersistentMount(dir: string, mounts: MountEntry[]): boolean {
  const mount = findMount(dir, mounts);
  return Boolean(mount && mount.mountPoint !== '/' && !EPHEMERAL_FS_TYPES.has(mount.fsType));
}

/** Absolute path with symlinks resolved as far as the folder exists. */
function realDir(dir: string): string {
  const resolved = path.resolve(dir);
  try {
    return fs.realpathSync(resolved);
  } catch {
    return resolved;
  }
}

/** Folders whose files stay in the container's writable layer (lost when it is recreated). */
export function findUnmountedFolders(folders: DataFolder[], mounts: MountEntry[]): DataFolder[] {
  const seen = new Set<string>();
  return folders.filter((folder) => {
    const key = `${folder.kind}:${path.resolve(folder.path)}`;
    if (seen.has(key)) return false;
    seen.add(key);
    return !isOnPersistentMount(realDir(folder.path), mounts);
  });
}

/** Docker creates `/.dockerenv`, Podman `/run/.containerenv`. */
export const runsInContainer = (exists: (p: string) => boolean = fs.existsSync): boolean =>
  exists('/.dockerenv') || exists('/run/.containerenv');

export interface DataFolderCheck {
  /** False outside a container: then every folder is on the host and nothing is checked. */
  container: boolean;
  unmounted: DataFolder[];
}

/** Checks the folders against `/proc/self/mountinfo` when the server runs in a container. */
export function checkDataFolders(
  folders: DataFolder[],
  inContainer: boolean = runsInContainer(),
  readMountInfo: () => string = () => fs.readFileSync('/proc/self/mountinfo', 'utf-8'),
): DataFolderCheck {
  if (!inContainer) return { container: false, unmounted: [] };
  let mounts: MountEntry[];
  try {
    mounts = parseMountInfo(readMountInfo());
  } catch {
    return { container: true, unmounted: [] };
  }
  return { container: true, unmounted: findUnmountedFolders(folders, mounts) };
}

/** Logs one warning per unmounted folder; returns the check for callers that report it. */
export function warnUnmountedDataFolders(
  folders: DataFolder[],
  check: (folders: DataFolder[]) => DataFolderCheck = checkDataFolders,
): DataFolderCheck {
  const result = check(folders);
  for (const folder of result.unmounted) {
    console.warn(
      `[Config] WARNING: ${folder.kind} folder ${folder.path} is not on a Docker volume. ` +
        'Files written there are lost when the container is recreated (image update, compose change). ' +
        'Mount a volume there or choose a mounted folder.',
    );
  }
  return result;
}
