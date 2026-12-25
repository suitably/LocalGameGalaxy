// @vitest-environment happy-dom
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { afterEach, expect, it, vi } from 'vitest';

const star = vi.hoisted(() => ({ toPhone: (_line: string): void => undefined }));
vi.mock('../../../modules/party', () => ({ expectsPartyStar: () => true }));
vi.mock('../../../modules/room-game', () => ({
  followStarGuestLines: (
    _room: string,
    _app: string,
    serve: (lines: {
      onLine: (listener: (line: string) => void) => () => void;
      sendLine: () => boolean;
    }) => () => void,
  ) =>
    serve({
      onLine: (listener) => {
        star.toPhone = listener;
        return () => undefined;
      },
      sendLine: () => true,
    }),
}));
vi.mock('./useMelodiqRoomTransport', () => ({ MELODIQ_GAME_KEY: 'melodiq' }));

import { usePhoneConnection } from './usePhoneConnection';

Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });

afterEach(() => vi.restoreAllMocks());

it('logs a throwing game handler; the room transport still gets the message (#1457)', () => {
  const logged = vi.spyOn(console, 'error').mockImplementation(() => {});
  const failure = new Error('game bug');
  const onMessage = () => {
    throw failure;
  };
  const getIdentity = () => ({ name: 'Ann', hue: 3 });
  let connection!: ReturnType<typeof usePhoneConnection>;
  const Phone = () => {
    connection = usePhoneConnection('ROOM', [], { onMessage, getIdentity });
    return null;
  };
  const root = createRoot(document.createElement('div'));
  act(() => root.render(<Phone />));
  act(() => star.toPhone('{"type":"host_hello","partyId":"ROOM"}'));
  expect(connection.isConnected).toBe(true);

  const roomTransport = vi.fn();
  connection.addMessageListener(roomTransport);
  star.toPhone('{"type":"queue"}');

  expect(roomTransport).toHaveBeenCalledWith({ type: 'queue' });
  expect(logged.mock.calls).toEqual([['[MelodiqPhone] Message handler failed:', 'queue', failure]]);
  act(() => root.unmount());
});
