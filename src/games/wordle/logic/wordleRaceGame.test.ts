/** The race across a change of the device that runs it (ADR-0015) and a host reload. */
import { describe, expect, it } from 'vitest';
import { createMemoryTransport, type RoomRole } from '../../../modules/room-game';
import {
  SealedRoomPeer,
  generateSealKeyPair,
  packPublicKey,
} from '../../../modules/room-game/sealed';
import { INITIAL_RACE_STATE, type RaceAction, type RaceState, type RaceView } from './wordleRace';
import { RACE_GAME, RACE_KEEP } from './wordleRaceGame';

const PLAYERS = [
  { id: 'h', name: 'Hana' },
  { id: 's', name: 'Sam' },
];

/** Host `h` and `s` in the second round, after `s` won the first one. */
async function secondRound() {
  const transport = createMemoryTransport();
  const keys = { h: await generateSealKeyPair(), s: await generateSealKeyPair() };
  let saved: RaceState = INITIAL_RACE_STATE;
  const make = (id: 'h' | 's', isHost: boolean, initialState = INITIAL_RACE_STATE) => {
    const peer = new SealedRoomPeer<RaceState, RaceAction, RaceView>(RACE_GAME, {
      transport,
      channel: 'c',
      playerId: id,
      isHost,
      initialState,
      onChange: () => {},
      onState: (state) => {
        saved = state;
      },
      keyPair: Promise.resolve(keys[id]),
    });
    peer.start();
    return peer;
  };
  const host = make('h', true);
  const guest = make('s', false);
  const known = async (id: 'h' | 's') => ({ id, key: await packPublicKey(keys[id].publicKey) });
  const role = async (hostId: 'h' | 's', to: 'h' | 's' | null, from: 'h' | 's' | null) => ({
    hostId,
    standbyId: 's',
    mirrorTo: to && (await known(to)),
    mirrorFrom: from && (await known(from)),
  });
  const settle = async (...peers: (typeof host)[]) => {
    for (let i = 0; i < 12; i++) for (const p of peers) await p.idle();
  };
  const setRole = async (peer: typeof host, value: Promise<RoomRole>) =>
    peer.setRoomRole(await value);
  await setRole(host, role('h', 's', null));
  await setRole(guest, role('h', null, 'h'));
  const start: RaceAction = {
    type: 'START',
    hostId: 'h',
    players: PLAYERS,
    lang: 'en',
    target: 'APPLE',
  };
  host.dispatch(start);
  await settle(host, guest);
  guest.dispatch({ type: 'GUESS', playerId: 's', guess: 'APPLE' });
  await settle(host, guest);
  host.dispatch({ type: 'FINISH' });
  host.dispatch({ ...start, target: 'BREAD' });
  await settle(host, guest);
  guest.dispatch({ type: 'GUESS', playerId: 's', guess: 'CHAIR' });
  await settle(host, guest);
  return { host, guest, make, role, setRole, settle, saved: () => saved };
}

const running = {
  phase: 'playing',
  round: 2,
  players: [
    { id: 'h', wins: 0, guesses: 0 },
    { id: 's', wins: 1, guesses: 1 },
  ],
};

describe('word race when the running device changes', () => {
  it('the standby host goes on with the round and the win counts', async () => {
    const t = await secondRound();
    t.host.stop();
    await t.setRole(t.guest, t.role('s', null, 'h'));
    await t.settle(t.guest);
    expect(t.guest.isHost).toBe(true);
    expect(t.guest.current).toMatchObject({ ...running, hostId: 's' });
    expect(t.guest.current?.me?.guesses).toEqual(['CHAIR']);
  });

  it('a reloaded host goes on from the kept state, and the guest sees its board again', async () => {
    const t = await secondRound();
    t.host.stop();
    const reloaded = t.make('h', true, t.saved());
    await t.settle(reloaded, t.guest);
    expect(reloaded.current).toMatchObject(running);
    t.guest.dispatch({ type: 'GUESS', playerId: 's', guess: 'BREAD' });
    // The guess is on its way in a box: it counts if it arrives before the round ends.
    await t.settle(reloaded, t.guest);
    reloaded.dispatch({ type: 'FINISH' });
    await t.settle(reloaded, t.guest);
    expect(t.guest.current).toMatchObject({ phase: 'results', target: 'BREAD' });
    expect(t.guest.current?.players[1].wins).toBe(2);
  });
});

describe('what is kept of a race for a reload of the host page', () => {
  it('keeps a running round as it is, and after a round only the win counts', async () => {
    const t = await secondRound();
    const running = t.saved();
    expect(RACE_KEEP.forKeeping(running)).toBe(running);
    expect(RACE_KEEP.isState(JSON.parse(JSON.stringify(running)))).toBe(true);
    expect(RACE_KEEP.isState({ ...running, players: [{ id: 'h' }] })).toBe(false);

    t.host.dispatch({ type: 'FINISH' });
    await t.settle(t.host, t.guest);
    const kept = RACE_KEEP.forKeeping(t.saved());
    expect(JSON.stringify(kept)).not.toMatch(/BREAD|CHAIR/);
    expect(kept).toMatchObject({ phase: 'lobby', round: 2, players: [{ wins: 0 }, { wins: 1 }] });
    // The host's roster effect seats the players again: the counts stay.
    const seated = RACE_GAME.reducer(kept, { type: 'SETUP', hostId: 'h', players: [PLAYERS[1]] });
    expect(seated.players).toMatchObject([{ id: 's', wins: 1 }]);
  });
});
