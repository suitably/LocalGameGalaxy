import { describe, expect, it } from 'vitest';
import type {
  RemoteSeparationHost,
  RemoteSeparationTask,
} from '../../../lib/companion/remoteSeparationApi';
import { remoteSeparationPercent, remoteSeparationView } from './remoteSeparation';

const host = (over: Partial<RemoteSeparationHost>): RemoteSeparationHost => ({
  hostId: 'h',
  name: 'Laptop',
  available: true,
  reason: null,
  ...over,
});
const task = (over: Partial<RemoteSeparationTask>): RemoteSeparationTask => ({
  songId: 's',
  hostName: 'Laptop',
  state: 'running',
  unreachable: false,
  progress: 40,
  bytesDone: 0,
  bytesTotal: 0,
  error: null,
  ...over,
});

describe('separation on another device', () => {
  it('shows the open request of this song, not of another one', () => {
    expect(remoteSeparationView('s', [host({})], [task({})]).kind).toBe('open');
    expect(remoteSeparationView('other', [host({})], [task({})]).kind).toBe('offer');
  });

  it('offers only devices that take the request, with the last failure', () => {
    const hosts = [host({ hostId: 'a', available: false, reason: 'not_installed' }), host({})];
    const view = remoteSeparationView('s', hosts, [task({ state: 'failed', error: 'boom' })]);
    expect(view).toMatchObject({ kind: 'offer', failure: 'boom', hosts: [{ hostId: 'h' }] });
  });

  it('says what is missing when no device takes it', () => {
    expect(remoteSeparationView('s', [], [])).toMatchObject({ kind: 'missing', host: null });
    const hosts = [
      host({ hostId: 'a', available: false, reason: 'unreachable' }),
      host({ hostId: 'b', available: false, reason: 'not_allowed' }),
    ];
    expect(remoteSeparationView('s', hosts, [])).toMatchObject({ host: { hostId: 'b' } });
  });

  it('counts the upload by bytes and the job by its percent', () => {
    expect(remoteSeparationPercent(task({}))).toBe(40);
    expect(remoteSeparationPercent(task({ state: 'sending', bytesDone: 1, bytesTotal: 4 }))).toBe(
      25,
    );
    expect(remoteSeparationPercent(task({ state: 'queued' }))).toBeNull();
  });
});
