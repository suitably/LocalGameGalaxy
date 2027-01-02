// @vitest-environment happy-dom
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { beforeEach, expect, it, vi } from 'vitest';
import { reportStorageWriteFailure } from '../../../../lib/storageWriteFailure';
import type { Song } from '../../db';
import { PlayerRuntime } from './PlayerRuntime';
import { useSessionEnd } from './useSessionEnd';

const repository = vi.hoisted(() => ({
  addPlayerScore: vi.fn(async (_entry: { profileId: string; score: number }) => {}),
  getPlayerScores: vi.fn(async () => []),
}));
vi.mock('../../logic/melodiqRepository', () => repository);
// Asked for its calls: a failure once reported stays for the whole session, here for all tests.
vi.mock('../../../../lib/storageWriteFailure', { spy: true });
beforeEach(() => vi.clearAllMocks());

Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });

const singer = (id: string) => new PlayerRuntime({ id, name: id, hue: 1, deviceId: 'mic' });

/** Ends a song of these singers; returns the rows of the score board. */
async function endSong(singers: PlayerRuntime[]) {
  const setResults = vi.fn();
  function Session() {
    const { handleSongEnd } = useSessionEnd({
      playersRef: { current: singers },
      song: { id: 'song' } as Song,
      setResults,
      setIsFinished: () => {},
      setIsPlaying: () => {},
      videoRef: { current: null },
      role: { kind: 'host', hasTv: false },
    });
    return <button onClick={() => void handleSongEnd()} />;
  }
  const host = document.createElement('div');
  const root = createRoot(host);
  await act(async () => root.render(<Session />));
  await act(async () => host.querySelector('button')!.click());
  await act(async () => root.unmount());
  return setResults.mock.calls[0][0];
}

it('stores no score for a singer whose microphone never opened (#1468)', async () => {
  const heard = singer('heard');
  heard.trackScores = { 0: 1200 };
  const unheard = singer('unheard');
  unheard.micFailure = 'denied';
  const results = await endSong([heard, unheard]);

  expect(repository.addPlayerScore.mock.calls.map(([entry]) => entry.profileId)).toEqual(['heard']);
  expect(results).toMatchObject([
    { score: 1200, isRemote: false },
    { score: 0, isRemote: false, isNewRecord: false },
  ]);
  expect(reportStorageWriteFailure).not.toHaveBeenCalled();
});

it('shows a score that cannot be stored and brings up the storage warning (#2264)', async () => {
  const silent = [vi.spyOn(console, 'error'), vi.spyOn(console, 'warn')];
  silent.forEach((spy) => spy.mockImplementation(() => {}));
  repository.addPlayerScore.mockRejectedValueOnce(new DOMException('full', 'QuotaExceededError'));
  const heard = singer('heard');
  heard.trackScores = { 0: 1200 };
  expect(await endSong([heard])).toMatchObject([{ score: 1200, isNewRecord: false }]);
  expect(reportStorageWriteFailure).toHaveBeenCalledOnce();
  silent.forEach((spy) => spy.mockRestore());
});
