// @vitest-environment node
import { describe, it, expect, vi } from 'vitest';
import { createMemoryTransport, type RoomRole } from '../../../../modules/room-game';
import { generateSealKeyPair, packPublicKey } from '../../../../modules/room-game/sealed';
import { TableMirrorPeer, type TableMirrorMessage } from '../tableMirrorPeer';
import { validateAndSanitizeGame } from '../gameValidator';
import type { TabletopGameDefinition } from '../types';

const table = (x: number, extra: Partial<TabletopGameDefinition> = {}): TabletopGameDefinition => ({
  ...validateAndSanitizeGame({ id: 'standard-cards', name: 'Cards' }),
  widgets: {
    secret: {
      id: 'secret',
      type: 'label',
      text: 'queen of hearts',
      x,
      y: 0,
      width: 10,
      height: 10,
      zIndex: 1,
    } as TabletopGameDefinition['widgets'][string],
  },
  ...extra,
});

/** Host `h`, standby `s` and another device `g` on an in-memory transport. */
function room({ supported = true } = {}) {
  const memory = createMemoryTransport();
  /** Set to lose what is published meanwhile. */
  const link = { down: false };
  const back = new Set<() => void>();
  const t: typeof memory = {
    onBack: (listener) => {
      back.add(listener);
      return () => back.delete(listener);
    },
    publish: (channel, msg) => {
      if (!link.down) memory.publish(channel, msg);
    },
    subscribe: memory.subscribe,
  };
  const sent: TableMirrorMessage[] = [];
  t.subscribe('c', (msg) => sent.push(msg as TableMirrorMessage));
  const pairs = new Map<string, Promise<CryptoKeyPair>>();
  const pairOf = (id: string) => {
    if (!pairs.has(id)) pairs.set(id, generateSealKeyPair());
    return pairs.get(id)!;
  };
  const known = async (id: string) => ({
    id,
    key: await packPublicKey((await pairOf(id)).publicKey),
  });
  const devices: Record<string, TableMirrorPeer> = {};
  const make = (id: string, isHost: boolean) => {
    const peer = new TableMirrorPeer({
      transport: t,
      channel: 'c',
      playerId: id,
      isHost,
      keyPair: pairOf(id),
      supported,
    });
    peer.start();
    devices[id] = peer;
    return peer;
  };
  /** What `partyStandby.roleFor` tells each device; `before` is the host before. */
  const roles = async (host: string, standby: string | null, before?: string, to = 'hsg') => {
    for (const me of to) {
      const mirrorTo = me === host ? standby : me === before ? host : null;
      const mirrorFrom = me === host ? before : host;
      const role: RoomRole = {
        hostId: host,
        standbyId: standby,
        mirrorTo: mirrorTo ? await known(mirrorTo) : null,
        mirrorFrom: mirrorFrom ? await known(mirrorFrom) : null,
      };
      devices[me]?.setRoomRole(role);
    }
  };
  const settle = async () => {
    for (let i = 0; i < 12; i++) for (const p of Object.values(devices)) await p.idle();
  };
  const mirrors = () => sent.filter((m) => m.kind === 'mirror');
  const reconnect = () => {
    link.down = false;
    for (const listener of back) listener();
  };
  return { link, reconnect, make, roles, settle, mirrors };
}

async function running() {
  const r = room();
  const h = r.make('h', true);
  const s = r.make('s', false);
  const g = r.make('g', false);
  await r.roles('h', 's');
  h.setTable(table(1));
  await r.settle();
  return { ...r, h, s, g };
}

const x = (peer: TableMirrorPeer) => peer.table?.widgets.secret.x;

describe('TableMirrorPeer', () => {
  it('lets the standby go on from the latest table after the host is lost', async () => {
    const { h, s, roles, settle } = await running();
    h.setTable(table(2));
    h.setTable(table(3));
    await settle();
    h.stop();
    await roles('s', null, 'h', 'sg');
    await settle();
    expect(s.isHost).toBe(true);
    expect(x(s)).toBe(3);
    expect(s.waitingSince).toBeNull();
  });

  it('gives the standby what it missed as soon as it is online again (#1330)', async () => {
    const { h, s, link, reconnect, roles, settle } = await running();
    link.down = true;
    h.setTable(table(2));
    await settle();
    reconnect();
    await settle();
    h.stop();
    await roles('s', null, 'h', 'sg');
    await settle();
    expect(x(s)).toBe(2);
  });

  it('sends the whole table once, then deltas, and never readable', async () => {
    const { h, mirrors, settle } = await running();
    const first = JSON.stringify(mirrors()[0]).length;
    h.setTable(table(2));
    await settle();
    expect(mirrors()).toHaveLength(2);
    expect(JSON.stringify(mirrors()[1]).length).toBeLessThan(first);
    expect(JSON.stringify(mirrors())).not.toContain('queen of hearts');
  });

  it('gives a device that is neither standby nor new host nothing to go on from', async () => {
    const { g, roles, settle } = await running();
    expect(g.canContinue).toBe(false);
    await roles('g', null, 'h', 'g');
    await settle();
    expect(g.isHost).toBe(false);
    expect(g.waitingSince).not.toBeNull();
  });

  it('keeps the old host running until the new one has the table, then steps it down', async () => {
    const { h, g, roles, settle } = await running();
    // `g` gets the room without a key exchange: nothing can be sent to it.
    await roles('g', null, undefined, 'hg');
    await settle();
    expect(h.isHost).toBe(true);
    g.startAgain();
    await settle();
    expect(g.isHost).toBe(true);
    expect(g.table).toBeNull();
    expect(h.isHost).toBe(false);
  });

  it('hands the table to the player the host gives the room to', async () => {
    const { h, g, roles, settle } = await running();
    await roles('h', 'g');
    await h.idle();
    await roles('g', null, 'h');
    await settle();
    expect(g.isHost).toBe(true);
    expect(x(g)).toBe(1);
    expect(h.isHost).toBe(false);
  });

  it('gives the table back when the room returns to the first host', async () => {
    const { h, s, roles, settle } = await running();
    await roles('s', 'h', 'h');
    await settle();
    s.setTable(table(7));
    await settle();
    await roles('h', null, 's');
    await settle();
    expect(h.isHost).toBe(true);
    expect(x(h)).toBe(7);
    expect(s.isHost).toBe(false);
  });

  it('asks for the whole table after a missed delta', async () => {
    const { h, s, link, roles, settle } = await running();
    link.down = true;
    h.setTable(table(2, { name: 'lost' }));
    await settle();
    link.down = false;
    h.setTable(table(3, { name: 'lost' }));
    await settle();
    h.stop();
    await roles('s', null, 'h', 's');
    await settle();
    expect(s.table?.name).toBe('lost');
    expect(x(s)).toBe(3);
  });

  it('leaves the asset table out', async () => {
    const r = room();
    const h = r.make('h', true);
    const s = r.make('s', false);
    await r.roles('h', 's', undefined, 'hs');
    h.setTable(table(1, { assetFiles: { a: 'data:big' } }));
    await r.settle();
    await r.roles('s', null, 'h', 's');
    await r.settle();
    expect(s.table?.assetFiles).toBeUndefined();
  });

  it('sends nothing without WebCrypto', async () => {
    const r = room({ supported: false });
    const h = r.make('h', true);
    r.make('s', false);
    await r.roles('h', 's', undefined, 'hs');
    h.setTable(table(1));
    await r.settle();
    expect(r.mirrors()).toHaveLength(0);
  });

  it('does not restore the old table after A → B → A when `running` was lost', async () => {
    const { h, s, link, roles, settle } = await running();
    // h → s: the takeover's messages never reach h, which stays in the lobby.
    link.down = true;
    await roles('s', 'h', 'h');
    await settle();
    s.setTable(table(7));
    await settle();
    expect(h.isHost).toBe(true);
    link.down = false;
    // s → h: h has the room back before s's copy arrives.
    await roles('h', null, 's', 'h');
    await settle();
    await roles('h', null, 's', 's');
    await settle();
    expect(h.isHost).toBe(true);
    expect(x(h)).toBe(7);
    expect(s.isHost).toBe(false);
  });

  it('steps a host that missed `running` down at the new host next change', async () => {
    const { h, s, link, roles, settle } = await running();
    link.down = true;
    await roles('s', 'h', 'h');
    await settle();
    link.down = false;
    s.setTable(table(7));
    await settle();
    expect(h.isHost).toBe(false);
    await roles('h', null, 's');
    await settle();
    expect(x(h)).toBe(7);
  });

  it('keeps its table when the old host reloads and offers a stale one', async () => {
    const { h, s, make, roles, settle } = await running();
    h.stop();
    await roles('s', null, 'h', 's');
    await settle();
    s.setTable(table(7));
    // The reloaded page still believes it hosts, with `s` as its backup: a later run, old table.
    const again = make('h', true);
    await roles('h', 's', undefined, 'h');
    again.setTable(table(1));
    await settle();
    expect(s.isHost).toBe(true);
    expect(x(s)).toBe(7);
  });

  it('keeps what the returned host played over a later copy of the one in between', async () => {
    const { h, s, link, roles, settle } = await running();
    link.down = true;
    await roles('s', 'h', 'h'); // `running` is lost, and `s` drops out.
    await settle();
    await roles('h', null, 's', 'h');
    await settle();
    h.setTable(table(50));
    await settle();
    link.down = false;
    await roles('h', null, 's', 's');
    await settle();
    // It offered its old table first, then learned that h runs the table.
    expect(s.isHost).toBe(false);
    expect(x(h)).toBe(50);
  });

  /** A large Workshop import: images inlined into the widgets. */
  const large = (at: number) => {
    const game = table(at);
    const text = `data:image/png;base64,${'A'.repeat(3_200_000)}`;
    game.widgets.secret = { ...game.widgets.secret, text } as (typeof game.widgets)[string];
    return game;
  };

  it('backs up no table too large for one message, and resumes once it fits', async () => {
    const { h, s, roles, settle, mirrors } = await running();
    h.setTable(large(2));
    await settle();
    expect(h.tooLarge).toBe(true);
    // Only the word to drop the old copy went out.
    expect(JSON.stringify(mirrors().at(-1)).length).toBeLessThan(2000);
    expect(s.canContinue).toBe(false);
    // Asked again, the host does not serialize the same table a second time.
    const encode = vi.spyOn(TextEncoder.prototype, 'encode');
    s.hello();
    await settle();
    expect(encode.mock.calls.filter(([text]) => (text?.length ?? 0) > 1_000_000)).toHaveLength(0);
    encode.mockRestore();
    h.setTable(table(3));
    await settle();
    expect(h.tooLarge).toBe(false);
    h.stop();
    await roles('s', null, 'h', 's');
    await settle();
    expect(x(s)).toBe(3);
  });

  it('does not continue from a copy older than a table that no longer fitted', async () => {
    const { h, s, roles, settle } = await running();
    h.setTable(large(2));
    await settle();
    h.stop();
    await roles('s', null, 'h', 's');
    await settle();
    expect(s.isHost).toBe(false);
  });
});
