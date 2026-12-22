import { describe, expect, it } from 'vitest';
import {
  hostsAgain,
  judgeRoomState,
  takeoverOrder,
  type ClaimVerdict,
  type RoomEvidence,
} from './hostClaims';
import type { PartyPlayer, PartyRoomState } from './universalPartyManager';

const SECOND = 1000;
const NOW = 1_000 * SECOND;
const HOST_JOIN = 'x'.repeat(20);

const player = (id: string, slot: number, extra: Partial<PartyPlayer> = {}): PartyPlayer => ({
  id,
  name: id,
  avatarColor: '#000',
  isHost: false,
  score: 0,
  joinedAt: 1,
  slot,
  hostJoin: HOST_JOIN,
  ...extra,
});
const room = (extra: Partial<PartyRoomState> = {}): PartyRoomState => ({
  roomId: 'R',
  hostId: 'host',
  hostEpoch: 5,
  status: 'in_game',
  activeGame: 'tabletop',
  players: ['host', 'me', 'ben', 'mallory'].map((id, slot) => player(id, slot)),
  updatedAt: 1,
  ...extra,
});
const withBackup = (id: string) => room({ standby: { id, epoch: 5, at: 1 } });
/** `id` says that it took over from the host. */
const claim = (id: string, hostEpoch = 6, extra: Partial<PartyRoomState> = {}) =>
  room({ hostId: id, hostEpoch, replaces: { id: 'host', epoch: 5 }, ...extra });

const seen = (extra: Partial<RoomEvidence> = {}): RoomEvidence => ({
  myId: 'me',
  now: NOW,
  hearing: { since: 0, last: NOW },
  hostHeardAt: NOW,
  isPresent: () => true,
  ...extra,
});
const silentFor = (seconds: number, extra: Partial<RoomEvidence> = {}) =>
  seen({ hostHeardAt: NOW - seconds * SECOND, ...extra });
const judge = (
  by: string,
  incoming: PartyRoomState,
  evidence = seen(),
  known: PartyRoomState | null = room(),
): ClaimVerdict => judgeRoomState(known, incoming, by, evidence);
const claims = (id: string, evidence: RoomEvidence, known = room()) =>
  judge(id, claim(id), evidence, known);

describe('the word of the host', () => {
  it('counts for its own room, and for a handover to a player with exactly the next epoch', () => {
    expect(judge('host', room({ status: 'lobby' }))).toBe('apply');
    expect(judge('host', claim('ben'))).toBe('apply');
    expect(judge('host', claim('stranger'))).toBe('drop');
    for (const epoch of [5, 7]) expect(judge('host', claim('ben', epoch))).toBe('drop');
  });

  it('on first contact whoever hosts is believed, but nobody who names another host', () => {
    expect(judge('host', claim('ben'), seen(), null)).toBe('drop');
    expect(judge('host', room(), seen(), null)).toBe('apply');
    expect(judge('host', room(), seen(), room({ hostId: '' }))).toBe('apply');
    expect(judge('ben', room({ hostId: '' }), seen(), null)).toBe('drop');
  });
});

describe('what a member says', () => {
  it('never counts as the word of the host', () => {
    expect(judge('mallory', room({ status: 'lobby' }), silentFor(60))).toBe('drop');
    expect(judge('mallory', claim('ben'), silentFor(60))).toBe('drop');
  });

  it('does not take the room from a host that says that it hosts', () => {
    expect(claims('mallory', seen())).toBe('hold');
    expect(claims('mallory', silentFor(19.9))).toBe('hold');
    expect(claims('mallory', silentFor(20))).toBe('apply');
  });

  it('cannot raise the epoch so far that nobody can follow it', () => {
    const gone = silentFor(60);
    expect(judge('mallory', claim('mallory', 2000), gone)).toBe('apply');
    // Only a person can say that this device's clock is behind.
    expect(judge('mallory', claim('mallory', 2001), gone)).toBe('hold');
    expect(judge('host', room({ hostEpoch: 2001 }))).toBe('drop');
    for (const epoch of [Number.MAX_SAFE_INTEGER, Infinity, NaN, -1, 1.5])
      expect(judge('mallory', claim('mallory', epoch), gone)).toBe('drop');
  });

  it('counts only from somebody who is here and was in the room', () => {
    expect(claims('ben', silentFor(60, { isPresent: (id) => id !== 'ben' }))).toBe('hold');
    expect(claims('stranger', silentFor(60))).toBe('hold');
  });
});

describe('a guest whose host is silent', () => {
  it('waits for the named backup first, while that one is heard', () => {
    const known = withBackup('ben');
    expect(claims('ben', silentFor(20), known)).toBe('apply');
    expect(claims('mallory', silentFor(39.9), known)).toBe('hold');
    expect(claims('mallory', silentFor(40), known)).toBe('apply');
    const backupIsGone = silentFor(20, { isPresent: (id) => id !== 'ben' });
    expect(claims('mallory', backupIsGone, known)).toBe('apply');
  });

  it('does not count its own outage', () => {
    const back = { since: NOW - 19 * SECOND, last: NOW };
    expect(claims('ben', silentFor(60, { hearing: back }))).toBe('hold');
    const hearsNobody = { since: 0, last: NOW - 10 * SECOND };
    expect(claims('ben', silentFor(60, { hearing: hearsNobody }))).toBe('hold');
    // A host never heard since the page was opened counts from then on.
    const opened = { hearing: { since: NOW - 20 * SECOND, last: NOW }, hostHeardAt: undefined };
    expect(claims('ben', seen(opened))).toBe('apply');
  });

  it('follows at once when the host left, the backup first', () => {
    const left = seen({ hostLeftAt: NOW - SECOND });
    expect(claims('ben', left)).toBe('apply');
    expect(claims('mallory', left, withBackup('ben'))).toBe('hold');
    expect(claims('ben', left, withBackup('ben'))).toBe('apply');
    const longAgo = seen({ hostLeftAt: NOW - 20 * SECOND });
    expect(claims('mallory', longAgo, withBackup('ben'))).toBe('apply');
  });

  it('follows whom its host follows, in exactly that epoch', () => {
    const follows = (id: string, epoch: number) => seen({ hostFollows: { id, epoch } });
    expect(claims('ben', follows('ben', 6))).toBe('apply');
    expect(judge('ben', claim('ben', 3), follows('ben', 3))).toBe('apply');
    expect(claims('ben', follows('ben', 7))).toBe('hold');
    expect(claims('ben', follows('mallory', 6))).toBe('hold');
  });
});

describe('two takeovers from the same host', () => {
  const order = ['ben', 'mallory', 'me'];
  const takeover = { at: NOW - 19 * SECOND, from: { id: 'host', epoch: 5 }, order };
  const followed = claim('mallory');

  it('are settled by the order, for 20 s', () => {
    expect(claims('ben', seen({ takeover }), followed)).toBe('apply');
    expect(claims('me', seen({ takeover }), followed)).toBe('hold');
    const late = { ...takeover, at: NOW - 20 * SECOND };
    expect(claims('ben', seen({ takeover: late }), followed)).toBe('hold');
  });

  it('are two only if both name that host and epoch', () => {
    for (const replaces of [undefined, { id: 'host', epoch: 4 }, { id: 'me', epoch: 5 }])
      expect(judge('ben', claim('ben', 6, { replaces }), seen({ takeover }), followed)).toBe(
        'hold',
      );
  });

  it('are ordered by what the host said: its backup, seats, then who watches', () => {
    const players = [
      player('host', 0),
      player('cleo', 2),
      player('ben', 1, { spectator: true }),
      player('dora', 3),
    ];
    expect(takeoverOrder(room({ players }))).toEqual(['cleo', 'dora', 'ben']);
    const standby = { id: 'dora', epoch: 5, at: 1 };
    expect(takeoverOrder(room({ players, standby }))).toEqual(['dora', 'cleo', 'ben']);
  });
});

describe('the host itself', () => {
  const away = (seconds: number, endedAgo = 1, extra: Partial<RoomEvidence> = {}) =>
    seen({
      myId: 'host',
      absence: {
        length: seconds * SECOND,
        endedAt: NOW - endedAgo * SECOND,
        members: ['host', 'me', 'ben'],
      },
      ...extra,
    });

  it('stays while it was not away, whatever others claim', () => {
    expect(claims('ben', seen({ myId: 'host' }))).toBe('hold');
    expect(claims('ben', away(14.9))).toBe('hold');
  });

  it('follows after 15 s away, but only somebody who was here before, and only soon after', () => {
    expect(claims('ben', away(15))).toBe('apply');
    expect(claims('mallory', away(15))).toBe('hold');
    expect(claims('ben', away(15, 60))).toBe('hold');
  });

  it('lets its named backup go first', () => {
    const known = withBackup('ben');
    expect(claims('ben', away(15), known)).toBe('apply');
    expect(claims('me', away(34.9), known)).toBe('hold');
    expect(claims('me', away(35), known)).toBe('apply');
    // Right after its return it has not heard the backup yet.
    const noBackup = { isPresent: (id: string) => id !== 'ben' };
    expect(claims('me', away(16, 4.9, noBackup), known)).toBe('hold');
    expect(claims('me', away(16, 5, noBackup), known)).toBe('apply');
  });

  it('gives the room back only to the device named for it', () => {
    const back = seen({ myId: 'host', handBackTo: 'ben' });
    expect(claims('ben', back)).toBe('apply');
    expect(claims('mallory', back)).toBe('hold');
  });
});

describe('two devices that follow each other', () => {
  it('agree on the one that hosts again', () => {
    const [a, b] = [
      { id: 'a', epoch: 6 },
      { id: 'b', epoch: 5 },
    ];
    expect([hostsAgain(a, b, undefined), hostsAgain(b, a, undefined)]).toEqual([true, false]);
    const [c, d] = [{ ...a, epoch: 5 }, b];
    const takeover = { at: 0, from: { id: 'x', epoch: 4 }, order: ['b', 'a'] };
    expect([hostsAgain(c, d, takeover), hostsAgain(d, c, takeover)]).toEqual([false, true]);
    expect([hostsAgain(c, d, undefined), hostsAgain(d, c, undefined)]).toEqual([true, false]);
  });
});
