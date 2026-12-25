// @vitest-environment happy-dom
/** Saving this device's seats keeps the round in the app language (#1792). */
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { expect, it, vi } from 'vitest';
import { LocalGameEngine } from '../logic/engine';
import type { GameSnapshot } from '../logic/types';
import { useGuessArtSeats } from './useGuessArtSeats';

vi.mock('../logic/db', () => import('../logic/memoryDb.testUtils'));
vi.mock('../logic/guessArtMailbox', () => ({ guessArtPublisher: { request: vi.fn() } }));
// Without a stored id every call would return a new device.
vi.mock('../../../lib/deviceIdentity', () => ({ getDeviceId: () => 'this-phone' }));
Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });

it('shows an English guest the English word of a German game', async () => {
  const game = await LocalGameEngine.createGame({ players: ['Anna', 'Ben'], language: 'de' });
  await LocalGameEngine.selectWord(game.id, { word: 'Hund', languageCode: 'de' });
  // A player without seat data (older app version) makes the hook save the seats.
  const legacy = (await LocalGameEngine.getGameSnapshot(game.id)).game;
  const players = legacy.players.map(({ id, name }) => ({ id, name }));
  await LocalGameEngine.updateGameDetails(game.id, { players: () => players });

  const saved = vi.fn<(snap: GameSnapshot) => void>();
  const Host = () => {
    useGuessArtSeats({ ...legacy, players }, 'en', saved);
    return null;
  };
  const root = createRoot(document.createElement('div'));
  await act(async () => root.render(<Host />));
  await vi.waitFor(() => expect(saved).toHaveBeenCalled());
  expect(saved.mock.calls[0][0].round?.word).toBe('Dog');
  act(() => root.unmount());
});
