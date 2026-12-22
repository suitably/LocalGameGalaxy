import { describe, expect, it } from 'vitest';
import type { HostTerm } from './hostClaims';
import { HostWatch } from './hostWatch';
import type { PartyPlayer, PartyRoomState } from './universalPartyManager';

const SECOND = 1000;
const START = 1_000 * SECOND;

const player = (id: string, slot: number): PartyPlayer => ({
  id,
  name: id,
  avatarColor: '#000',
  isHost: false,
  score: 0,
  joinedAt: 1,
  slot,
  hostJoin: 'x'.repeat(60),
});
const room = (extra: Partial<PartyRoomState> = {}): PartyRoomState => ({
  roomId: 'R',
  hostId: 'host',
  hostEpoch: 5,
  status: 'lobby',
  activeGame: null,
  players: ['host', 'me', 'ben'].map(player),
  updatedAt: 1,
  ...extra,
});
const claim = (id: string) =>
  room({ hostId: id, hostEpoch: 6, replaces: { id: 'host', epoch: 5 } });
const term = (id: string, epoch = 5): HostTerm => ({ id, epoch });

/** Player `myId` with a clock; `hear(by, follows, page)` is a ping. */
function watching(myId = 'me', known = room(), aliveAt?: number) {
  const watch = new HostWatch(() => myId, START, aliveAt);
  const at = (seconds: number) => START + seconds * SECOND;
  const hear = (seconds: number, by: string, follows = term('host'), page = by) =>
    watch.heardPing(known, { by, page }, follows, at(seconds));
  /** Everybody pings every 3 s from `from` up to `to`, this device too. */
  const hearAll = (from: number, to: number, ids: string[], follows = term('host')) => {
    for (let s = from; s <= to; s += 3) {
      watch.spoke(known, at(s));
      for (const id of ids) hear(s, id, follows);
    }
  };
  return { watch, at, hear, hearAll, known };
}

describe('a farewell', () => {
  it('of one page does not end the host while another page hosts', () => {
    const { watch, at, hear, known } = watching();
    hear(1, 'host', term('host'), 'first');
    hear(1, 'host', term('host'), 'second');
    const bye = (page: string) =>
      watch.heardFarewell(known, { by: 'host', page }, term('host'), at(2));
    bye('first');
    expect(watch.mayTakeOver(known, at(2))).toBe(false);
    bye('second');
    expect(watch.mayTakeOver(known, at(2))).toBe(true);
    // A page that was not heard before goes on.
    hear(3, 'host', term('host'), 'third');
    expect(watch.mayTakeOver(known, at(3))).toBe(false);
  });

  it('counts only for the epoch it names', () => {
    const { watch, at, hear, known } = watching();
    hear(1, 'host');
    watch.heardFarewell(known, { by: 'host', page: 'host' }, term('host', 4), at(2));
    expect(watch.mayTakeOver(known, at(2))).toBe(false);
  });
});

describe('the named backup', () => {
  const standby = { id: 'me', epoch: 5, at: 1 };

  it('takes over after 20 s, but not while it hears nobody', () => {
    const { watch, at, hearAll, known } = watching('me', room({ standby }));
    hearAll(0, 3, ['host', 'ben']);
    hearAll(6, 24, ['ben']);
    expect(watch.mustTakeOver(known, at(22))).toBe(false);
    expect(watch.mustTakeOver(known, at(24))).toBe(true);
    // Everybody is silent: its person may still decide, the device does not.
    expect(watch.mustTakeOver(known, at(33))).toBe(false);
    expect(watch.mayTakeOver(known, at(33))).toBe(true);
    expect(watch.mayClaim(known, at(24))).toBe(false);
    expect(watch.mayClaim(known, at(33))).toBe(true);
  });

  it('alone with the host: its person may take over after 20 s, not 40', () => {
    const { watch, at, hearAll, known } = watching('me', room({ standby }));
    hearAll(0, 3, ['host']);
    expect(watch.mayClaim(known, at(22))).toBe(false);
    expect(watch.mustTakeOver(known, at(23))).toBe(false);
    expect(watch.mayClaim(known, at(23))).toBe(true);
  });
});

describe('anybody but the named backup', () => {
  const known = room({ standby: { id: 'ben', epoch: 5, at: 1 } });

  it('waits 20 s more while the backup is here, also when the host left the room', () => {
    const { watch, at, hear, hearAll } = watching('me', known);
    hearAll(0, 9, ['host', 'ben']);
    watch.heardFarewell(known, { by: 'host', page: 'host' }, term('host'), at(10));
    hearAll(12, 27, ['ben']);
    expect(watch.mayTakeOver(known, at(12))).toBe(true);
    expect(watch.mayClaim(known, at(12))).toBe(false);
    expect(watch.mayClaim(known, at(29))).toBe(false);
    hear(30, 'ben');
    expect(watch.mayClaim(known, at(30))).toBe(true);
  });

  it('may take over at once when the backup is gone, too', () => {
    const { watch, at, hearAll } = watching('me', known);
    hearAll(0, 9, ['host', 'ben']);
    watch.heardFarewell(known, { by: 'host', page: 'host' }, term('host'), at(10));
    expect(watch.mayClaim(known, at(25))).toBe(true);
  });

  it('waits 40 s when the host fell silent and the backup is here', () => {
    const { watch, at, hearAll } = watching('me', known);
    hearAll(0, 0, ['host']);
    hearAll(3, 42, ['ben']);
    expect(watch.mayClaim(known, at(39))).toBe(false);
    expect(watch.mayClaim(known, at(42))).toBe(true);
  });
});

describe('the host after an absence', () => {
  it('knows it from before a reload', () => {
    const awaySince = START - 30 * SECOND;
    const { watch, at, hear, known } = watching('host', room(), awaySince);
    watch.spoke(known, at(0));
    hear(1, 'ben', term('ben', 6));
    expect(watch.judge(known, claim('ben'), { by: 'ben', page: 'ben' }, at(1))).toBe('apply');

    const stayed = watching('host');
    stayed.watch.spoke(known, at(0));
    stayed.hear(1, 'ben', term('ben', 6));
    expect(stayed.watch.judge(known, claim('ben'), { by: 'ben', page: 'ben' }, at(1))).toBe('hold');
  });

  it('knows it when only the connection was gone and it went on by itself', () => {
    const { watch, at, hear, hearAll, known } = watching('host');
    hearAll(0, 3, ['ben']);
    hearAll(6, 21, []);
    hear(22, 'ben', term('ben', 6));
    expect(watch.judge(known, claim('ben'), { by: 'ben', page: 'ben' }, at(22))).toBe('apply');
  });

  it('is remembered as away while it hears nobody', () => {
    const { watch, at, hear, known } = watching('host');
    hear(1, 'ben');
    expect(watch.spoke(known, at(10))).toBe(at(10));
    expect(watch.spoke(known, at(17))).toBe(at(1));
  });
});

describe('two devices that follow each other', () => {
  it('get 5 s to settle it before one of them hosts again', () => {
    const known = room({ hostId: 'ben', hostEpoch: 5 });
    const { watch, at, hear } = watching('me', known);
    hear(0, 'ben', term('me', 6));
    hear(3, 'ben', term('me', 6));
    expect(watch.due(known, at(4))).toBeNull();
    hear(5, 'ben', term('me', 6));
    expect(watch.due(known, at(5))).toMatchObject({ hostId: 'me', hostEpoch: 6 });
  });
});

describe('a replaced host', () => {
  /** This device took over; `host` still says that it hosts, from second 1 on. */
  function replaced() {
    const seen = watching('me', claim('me'));
    seen.watch.hostChanged(room(), claim('me'), START);
    return seen;
  }
  const verdict = ({ watch, at, known }: ReturnType<typeof replaced>, seconds: number) =>
    watch.judge(known, room(), { by: 'host', page: 'host' }, at(seconds));

  it('gets the room back after 10 s, not when it had already followed', () => {
    const seen = replaced();
    seen.hearAll(1, 10, ['host']);
    expect(verdict(seen, 10)).toBe('hold');
    seen.hearAll(13, 13, ['host']);
    expect(verdict(seen, 13)).toBe('apply');

    const followed = replaced();
    followed.hear(1, 'host', term('me', 6));
    followed.hearAll(4, 22, ['host']);
    expect(verdict(followed, 22)).toBe('hold');
  });
});

describe('a held claim', () => {
  it('waits for the person when two hosts were there on arrival, however late the screen asks', () => {
    const { watch, at, hear, known } = watching();
    watch.hostChanged(null, known, START);
    const other = room({ hostId: 'ben', hostEpoch: 9 });
    for (const seconds of [1, 4, 7]) {
      hear(seconds, 'host');
      hear(seconds, 'ben', term('ben', 9));
      watch.judge(known, other, { by: 'ben', page: 'ben' }, at(seconds));
      expect(watch.due(known, at(seconds))).toBeNull();
    }
    expect(watch.choice(known, at(8))).toEqual(['host', 'ben']);
  });

  it('is none when it comes from another page of this device', () => {
    const { watch, at, hearAll, known } = watching();
    hearAll(0, 3, ['host', 'ben']);
    const mine = claim('me');
    expect(watch.judge(known, mine, { by: 'me', page: 'other' }, at(3))).toBe('hold');
    hearAll(6, 27, ['ben']);
    // That page may be long gone. If it still hosts, it says so again.
    expect(watch.due(known, at(27))).toBeNull();
    expect(watch.judge(known, mine, { by: 'me', page: 'other' }, at(27))).toBe('apply');
  });
});
