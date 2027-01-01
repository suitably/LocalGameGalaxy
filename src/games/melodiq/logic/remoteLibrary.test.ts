import { describe, expect, it } from 'vitest';
import type { RemoteDevice, RemoteLibraryStatus } from '../../../lib/companion/remoteLibraryApi';
import { downloadPercent, needsReload, newlyAway, withoutRemoteSongs } from './remoteLibrary';

const device = (hostId: string, state: RemoteDevice['state']): RemoteDevice => ({
  hostId,
  name: hostId,
  state,
  reason: state === 'away' ? 'unreachable' : null,
});
const status = (over: Partial<RemoteLibraryStatus> = {}): RemoteLibraryStatus => ({
  revision: 1,
  devices: [device('pc', 'online')],
  download: null,
  ...over,
});
const download = (state: 'running' | 'done') => ({
  id: 'a',
  status: state,
  bytesDone: 5,
  bytesTotal: 10,
  error: null,
});

describe('remote library', () => {
  it('names a device only when it was there before', () => {
    const before = [device('pc', 'online'), device('nas', 'unknown')];
    const after = [device('pc', 'away'), device('nas', 'away')];
    expect(newlyAway(before, after).map((d) => d.hostId)).toEqual(['pc']);
    expect(newlyAway(after, after)).toEqual([]);
  });

  it('reads the list again after a change or a finished download', () => {
    expect(needsReload(null, status())).toBe(true);
    expect(needsReload(null, status({ devices: [] }))).toBe(false);
    expect(needsReload(status(), status())).toBe(false);
    expect(needsReload(status(), status({ revision: 2 }))).toBe(true);
    expect(
      needsReload(
        status({ download: download('running') }),
        status({ download: download('done') }),
      ),
    ).toBe(true);
  });

  it('counts the download and keeps remote songs out of the stored list', () => {
    expect(downloadPercent(download('running'))).toBe(50);
    expect(withoutRemoteSongs([{ id: 'a' }, { id: 'b', origin: {} }])).toEqual([{ id: 'a' }]);
  });
});
