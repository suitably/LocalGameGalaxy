// @vitest-environment happy-dom
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { afterEach, expect, it, vi } from 'vitest';

const star = vi.hoisted(() => ({
  toPhone: (_line: string): void => undefined,
  fromPhone: vi.fn((_line: string) => true),
}));
vi.mock('../../../modules/party', () => ({ expectsPartyStar: () => true }));
vi.mock('../../../modules/room-game', () => ({
  followStarGuestLines: (
    _room: string,
    _app: string,
    serve: (lines: {
      onLine: (listener: (line: string) => void) => () => void;
      sendLine: (line: string) => boolean;
    }) => () => void,
  ) =>
    serve({
      onLine: (listener) => {
        star.toPhone = listener;
        return () => undefined;
      },
      sendLine: star.fromPhone,
    }),
}));
vi.mock('../../../lib/webrtc/partyCertificate', () => ({
  partyCertificate: () => Promise.resolve({ fingerprint: 'the-certificate' }),
}));
vi.mock('./useMelodiqRoomTransport', () => ({ MELODIQ_GAME_KEY: 'melodiq' }));

import { partySecret } from '../../../lib/webrtc/logic/deviceSecrets';
import { usePhoneConnection } from './usePhoneConnection';

Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });

afterEach(() => vi.restoreAllMocks());

it('logs a throwing game handler; the room transport still gets the message (#1457)', async () => {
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
  await act(async () => root.render(<Phone />));
  act(() => star.toPhone('{"type":"host_hello","partyId":"ROOM"}'));
  expect(connection.isConnected).toBe(true);
  // Both marks, so that the host knows the phone again when it falls back to the tracker (#2214)
  expect(JSON.parse(star.fromPhone.mock.lastCall![0])).toMatchObject({
    type: 'identify',
    secret: partySecret('ROOM'),
    certificate: 'the-certificate',
  });

  const roomTransport = vi.fn();
  connection.addMessageListener(roomTransport);
  star.toPhone('{"type":"queue"}');

  expect(roomTransport).toHaveBeenCalledWith({ type: 'queue' });
  expect(logged.mock.calls).toEqual([['[MelodiqPhone] Message handler failed:', 'queue', failure]]);
  act(() => root.unmount());
});
