import path from 'node:path';
// Paths from `src/`: the client's cross-game lint rule matches `../melodiq/**` by name.
import { melodiqStateDir } from '../../plugins/melodiq/services/stateDir';
import { readStateFile, writeStateFile } from '../../plugins/share/stateFile';

/** `HOST_DISCOVERY=off` leaves the network alone: nothing is announced and nothing is listened for. */
export const discoveryAllowed = (env: NodeJS.ProcessEnv = process.env): boolean =>
  env.HOST_DISCOVERY !== 'off';

/** The owner's switch for the announcement, in `host-discovery.json`; on unless turned off. */
export class DiscoverySettings {
  constructor(private readonly dir: () => string = melodiqStateDir) {}

  private file(): string {
    return path.join(this.dir(), 'host-discovery.json');
  }

  announce(): boolean {
    return readStateFile(this.file()).announce !== false;
  }

  setAnnounce(announce: boolean): void {
    writeStateFile(this.file(), { announce });
  }
}
