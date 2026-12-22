import { describe, expect, it } from 'vitest';
import { hostIsGone, hostRanking, judgeRoomState, type RoomEvidence } from './hostClaims';
import type { PartyPlayer, PartyRoomState } from './universalPartyManager';

const WD = '192.168.1.20:47800:AbC-_0123456789';
const player = (id: string, slot: number, extra: Partial<PartyPlayer> = {}): PartyPlayer => ({
  id,
  name: id,
  avatarColor: '#000',
  isHost: id === 'host',
  score: 0,
  joinedAt: 1,
  slot,
  ...extra,
});
/** Host, then this device, Ben and the attacker Mallory. */
const PLAYERS = [player('host', 0), player('me', 1), player('ben', 2), player('mallory', 3)];
const room = (extra: Partial<PartyRoomState> = {}): PartyRoomState => ({
  roomId: 'R',
  hostId: 'host',
  hostEpoch: 5,
  status: 'in_game',
  activeGame: 'werewolf',
  players: PLAYERS,
  updatedAt: 1,
  ...extra,
});
const NOW = 1_000_000;
/** This device has been here for long and heard everybody just now. */
const seen = (extra: Partial<RoomEvidence> = {}): RoomEvidence => ({
  myId: 'me',
  now: NOW,
  hearing: { since: NOW - 600_000, last: NOW - 1000 },
  hostHeardAt: NOW - 1000,
  hostLeft: false,
  isPresent: () => true,
  claimedAt: NOW,
  ...extra,
});
/** The host was last heard `ms` ago, the others still are. */
const silentFor = (ms: number, extra: Partial<RoomEvidence> = {}) =>
  seen({ hostHeardAt: NOW - ms, ...extra });
const claim = (id: string, hostEpoch = 6, extra: Partial<PartyRoomState> = {}) =>
  room({ hostId: id, hostEpoch, ...extra });
const judge = (by: string, incoming: PartyRoomState, evidence = seen(), known = room()) =>
  judgeRoomState(known, incoming, by, evidence);

describe('what the host says', () => {
  it('counts: its state, and the handover it signed', () => {
    expect(judge('host', room())).toBe('apply');
    expect(judge('host', claim('ben'))).toBe('apply');
  });

  it('a handover names a player of the room and a later epoch', () => {
    expect(judge('host', claim('stranger'))).toBe('drop');
    for (const epoch of [5, 7]) expect(judge('host', claim('ben', epoch))).toBe('drop');
  });

  it('cannot end the counting', () => {
    expect(judge('host', room({ hostEpoch: 2000 }))).toBe('apply');
    expect(judge('host', room({ hostEpoch: 2001 }))).toBe('drop');
  });

  it('on first contact whoever hosts is believed, but nobody who names another host', () => {
    expect(judgeRoomState(null, claim('ben'), 'host', seen())).toBe('drop');
    expect(judgeRoomState(null, room(), 'host', seen())).toBe('apply');
    expect(judge('host', room(), seen(), room({ hostId: '' }))).toBe('apply');
    expect(judgeRoomState(null, room({ hostId: '' }), 'ben', seen())).toBe('drop');
  });
});

describe('what a member says', () => {
  it('never counts as the word of the host', () => {
    // A state that names the real host, or hands the room to somebody else.
    expect(judge('mallory', room({ status: 'lobby' }), silentFor(60_000))).toBe('drop');
    expect(judge('mallory', claim('ben'), silentFor(60_000))).toBe('drop');
  });

  it('does not take the room from a host that is heard', () => {
    expect(judge('mallory', claim('mallory'))).toBe('hold');
    expect(judge('mallory', claim('mallory', 5))).toBe('hold');
    expect(judge('mallory', claim('mallory'), silentFor(19_000))).toBe('hold');
    expect(judge('mallory', claim('mallory'), silentFor(20_000))).toBe('apply');
  });

  it('cannot raise the epoch so far that nobody can follow it', () => {
    const gone = silentFor(60_000);
    expect(judge('mallory', claim('mallory', 2000), gone)).toBe('apply');
    for (const epoch of [2001, Number.MAX_SAFE_INTEGER, Infinity, NaN, -1, 1.5])
      expect(judge('mallory', claim('mallory', epoch), gone)).toBe('drop');
  });
});

describe('whether the host is gone', () => {
  const gone = (extra: Partial<RoomEvidence>) => hostIsGone(seen(extra));

  it('is what this device heard itself', () => {
    expect(gone({})).toBe(false);
    expect(gone({ hostHeardAt: NOW - 20_000 })).toBe(true);
    // The old host itself says so.
    expect(gone({ hostLeft: true })).toBe(true);
  });

  it('does not follow from this device being cut off', () => {
    const hostHeardAt = NOW - 60_000;
    expect(gone({ hostHeardAt, hearing: { since: 0, last: NOW - 30_000 } })).toBe(false);
    expect(gone({ hostHeardAt, hearing: { since: NOW - 19_000, last: NOW } })).toBe(false);
    expect(gone({ hostHeardAt, hearing: { since: NOW - 20_000, last: NOW } })).toBe(true);
  });

  it('is clear sooner on a device that opened the room and never heard it', () => {
    const arrived = (ms: number) => ({
      hostHeardAt: undefined,
      hearing: { since: NOW - ms, last: NOW },
    });
    expect(gone(arrived(9000))).toBe(false);
    expect(gone(arrived(10_000))).toBe(true);
  });
});

describe('the backup the host named', () => {
  const players = PLAYERS.map((p) => (p.id === 'ben' ? { ...p, hostJoin: WD } : p));
  const named = room({ players, standby: { id: 'ben', epoch: 5, at: 1 } });
  const judgeNamed = (by: string, evidence: RoomEvidence) =>
    judge(by, claim(by, 6, { players }), evidence, named);

  it('goes first while it is here', () => {
    expect(hostRanking(named)).toEqual(['ben', 'me', 'mallory']);
    expect(judgeNamed('ben', silentFor(20_000))).toBe('apply');
    expect(judgeNamed('mallory', silentFor(20_000))).toBe('hold');
    // It did not take the room over in time.
    expect(judgeNamed('mallory', silentFor(40_000, { claimedAt: NOW - 20_000 }))).toBe('apply');
    const benIsAway = silentFor(20_000, { isPresent: (id: string) => id !== 'ben' });
    expect(judgeNamed('mallory', benIsAway)).toBe('apply');
  });

  it('has no say on a device that came later than the claim', () => {
    const late = seen({
      hostHeardAt: undefined,
      hearing: { since: NOW - 10_000, last: NOW },
      claimedAt: NOW - 8000,
    });
    expect(judgeNamed('mallory', late)).toBe('apply');
  });
});

it('a claim waits while its device is not heard: it may be a recording of its last state', () => {
  const evidence = silentFor(60_000, { isPresent: (id) => id !== 'ben' });
  expect(judge('ben', claim('ben'), evidence)).toBe('hold');
});

it('a claim counts at once when the old host follows exactly that one', () => {
  const judgeWhen = (id: string, epoch: number) =>
    judge('ben', claim('ben'), seen({ hostFollows: { id, epoch } }));
  expect(judgeWhen('ben', 6)).toBe('apply');
  // From an earlier change of the host, or for somebody else.
  expect(judgeWhen('ben', 4)).toBe('hold');
  expect(judgeWhen('mallory', 6)).toBe('hold');
});

describe('two devices that took over from the same host', () => {
  const ranking = hostRanking(room());
  const present = ['me', 'ben', 'mallory'];
  const following = (id: string, ago: number, extra: Partial<RoomEvidence> = {}) =>
    [seen({ takeover: { at: NOW - ago, ranking, present }, ...extra }), claim(id)] as const;

  it('the better-ranked one wins, but not later', () => {
    expect(judge('ben', claim('ben'), ...following('mallory', 5000))).toBe('apply');
    expect(judge('mallory', claim('mallory'), ...following('ben', 5000))).toBe('hold');
    expect(judge('ben', claim('ben'), ...following('mallory', 20_000))).toBe('hold');
    // The same on a device that took over itself.
    expect(judge('me', claim('me'), ...following('ben', 5000, { myId: 'ben' }))).toBe('apply');
    expect(judge('ben', claim('ben'), ...following('me', 5000))).toBe('hold');
  });

  it('later too, when they did not hear each other then', () => {
    const takeover = { at: NOW - 600_000, ranking, present: ['ben'] };
    const onBen = seen({ myId: 'ben', takeover });
    expect(judge('me', claim('me'), onBen, claim('ben'))).toBe('apply');
    expect(judge('mallory', claim('mallory'), onBen, claim('ben'))).toBe('hold');
    // The guests wait for their host to yield.
    expect(judge('me', claim('me'), { ...onBen, myId: 'cleo' }, claim('ben'))).toBe('hold');
  });
});

describe('a replaced host that was there all the time', () => {
  const judgeOld = (evidence: Partial<RoomEvidence>) =>
    judge('host', room(), seen(evidence), claim('ben'));

  it('gets the room back from the one that replaced it, after 10 s', () => {
    const onBen = { myId: 'ben', replaced: 'host' };
    expect(judgeOld({ ...onBen, claimedAt: NOW - 9000 })).toBe('hold');
    expect(judgeOld({ ...onBen, claimedAt: NOW - 10_000 })).toBe('apply');
    expect(judgeOld({ myId: 'ben', claimedAt: NOW - 10_000 })).toBe('hold');
  });

  it('and from the guests once that one follows it, or is gone', () => {
    expect(judgeOld({})).toBe('hold');
    expect(judgeOld({ hostFollows: { id: 'host', epoch: 5 } })).toBe('apply');
    expect(judgeOld({ hostHeardAt: NOW - 20_000 })).toBe('apply');
  });
});

describe('on the host itself', () => {
  const asHost = (extra: Partial<RoomEvidence> = {}) =>
    judge('ben', claim('ben'), seen({ myId: 'host', hostHeardAt: undefined, ...extra }));
  const members = ['host', 'ben'];

  it('a claim does not count unless it was away, and the claimant there before', () => {
    expect(asHost()).toBe('hold');
    expect(asHost({ absence: { endedAt: NOW - 3000, members } })).toBe('apply');
    expect(asHost({ absence: { endedAt: NOW - 3000, members: ['host'] } })).toBe('hold');
    expect(asHost({ absence: { endedAt: NOW - 60_000, members } })).toBe('hold');
  });
});
