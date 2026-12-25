// @vitest-environment happy-dom
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { expect, it, vi } from 'vitest';
import type { Song } from '../../db';
import { PlayerRuntime } from './PlayerRuntime';
import { useSessionEnd } from './useSessionEnd';

const repository = vi.hoisted(() => ({
  addPlayerScore: vi.fn(async (_entry: { profileId: string; score: number }) => {}),
  getPlayerScores: vi.fn(async () => []),
}));
vi.mock('../../logic/melodiqRepository', () => repository);

Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });

it('stores no score for a singer whose microphone never opened (#1468)', async () => {
  const singer = (id: string) => new PlayerRuntime({ id, name: id, hue: 1, deviceId: 'mic' });
  const heard = singer('heard');
  heard.trackScores = { 0: 1200 };
  const unheard = singer('unheard');
  unheard.micFailure = 'denied';
  const setResults = vi.fn();
  function Session() {
    const { handleSongEnd } = useSessionEnd({
      playersRef: { current: [heard, unheard] },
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

  expect(repository.addPlayerScore.mock.calls.map(([entry]) => entry.profileId)).toEqual(['heard']);
  const [results] = setResults.mock.calls[0];
  expect(results).toMatchObject([
    { score: 1200, isRemote: false },
    { score: 0, isRemote: false, isNewRecord: false },
  ]);
  await act(async () => root.unmount());
});
