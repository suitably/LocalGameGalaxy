import { describe, expect, it } from 'vitest';
import { FakeNetwork } from '../../lib/webrtc/qrLink/fakePeerConnection';
import { QrClientLink } from '../../lib/webrtc/qrLink/qrClientLink';
import { QrHostLink } from '../../lib/webrtc/qrLink/qrHostLink';
import type { RoomTransport } from './roomMessages';
import { createStarAwareTransport, isRoomStarRefusing, setRoomStar } from './roomStar';

type Fn = (msg: unknown) => void;

/** The brokers: every device hears the others, never itself. */
function fakeBrokers() {
  const subs = new Map<string, Set<{ device: string; fn: Fn; echo: boolean }>>();
  const published: { device: string; channel: string; msg: unknown }[] = [];
  const back = new Set<() => void>();
  const reconnect = () => back.forEach((listener) => listener());
  const port = (device: string, echo: boolean): RoomTransport => ({
    onBack(listener) {
      back.add(listener);
      return () => back.delete(listener);
    },
    publish(channel, msg) {
      published.push({ device, channel, msg });
      for (const sub of [...(subs.get(channel) ?? [])]) {
        if (sub.device !== device || (echo && sub.echo)) sub.fn(msg);
      }
    },
    subscribe(channel, fn) {
      const entry = { device, fn, echo };
      const set = subs.get(channel) ?? new Set();
      set.add(entry);
      subs.set(channel, set);
      return () => set.delete(entry);
    },
  });
  return { port, published, reconnect };
}

let rooms = 0;

function setup() {
  const brokers = fakeBrokers();
  const network = new FakeNetwork();
  const timing = { settleMs: 1, maxMs: 5 };
  const hostLink = new QrHostLink({ createPeer: network.createPeer, gatherTiming: timing });
  rooms += 1;

  /** A device: its usual transport echoes its own publishes (as BroadcastChannel does). */
  const device = (name: string) => {
    const roomId = `R${rooms}#${name}`;
    const transport = createStarAwareTransport(
      roomId,
      brokers.port(name, true),
      brokers.port(name, false),
    );
    const got: unknown[] = [];
    const stop = transport.subscribe('game', (msg) => got.push(msg));
    return { name, roomId, transport, got, stop };
  };

  const host = device('host');
  const openStar = () =>
    setRoomStar(host.roomId, { role: 'host', manager: hostLink, selfId: 'host' });

  /** A guest that scans in: its link to the host opens and becomes the room's star. */
  const linkGuest = async (guest: ReturnType<typeof device>) => {
    const link = new QrClientLink({
      deviceId: guest.name,
      createPeer: network.createPeer,
      gatherTiming: timing,
    });
    const offer = await hostLink.createOffer();
    const answer = await link.answer(offer!.packed);
    const isOpen = () => link.state === 'open';
    const onOpenChange = (listener: () => void) => link.onState(listener);
    setRoomStar(guest.roomId, { role: 'guest', link, selfId: guest.name, isOpen, onOpenChange });
    await hostLink.acceptAnswer(offer!.offerId, answer!);
    return link;
  };

  return { brokers, host, device, openStar, linkGuest };
}

const action = (from: string, n: number) => ({ kind: 'action', from, n });
const state = (n: number) => ({ kind: 'state', from: 'host', n });

describe('star-aware room transport', () => {
  it('is the usual transport while no star is named', () => {
    const { host, device } = setup();
    const cleo = device('cleo');
    host.transport.publish('game', state(1));
    cleo.transport.publish('game', action('cleo', 1));
    expect(host.got).toEqual([state(1), action('cleo', 1)]);
    expect(cleo.got).toEqual([state(1), action('cleo', 1)]);
  });

  it('carries host and linked guest over the star, each message once', async () => {
    const { brokers, host, device, openStar, linkGuest } = setup();
    const anna = device('anna');
    openStar();
    await linkGuest(anna);
    const before = brokers.published.length;

    host.transport.publish('game', state(1));
    anna.transport.publish('game', action('anna', 1));
    expect(anna.got).toEqual([state(1), action('anna', 1)]);
    expect(host.got).toEqual([state(1), action('anna', 1)]);
    // The linked guest itself sends nothing to the brokers; the host does, for broker guests.
    expect(brokers.published.slice(before).map((p) => p.device)).toEqual(['host', 'host']);
  });

  it('tells only who relies on the brokers that they are back (#1330)', async () => {
    const { brokers, device, openStar, linkGuest } = setup();
    const told: string[] = [];
    const [anna, cleo] = [device('anna'), device('cleo')];
    for (const { name, transport } of [anna, cleo]) transport.onBack?.(() => told.push(name));
    openStar();
    const link = await linkGuest(anna);
    told.length = 0;
    brokers.reconnect();
    expect(told).toEqual(['cleo']);
    link.close();
    brokers.reconnect();
    expect(told).toEqual(['cleo', 'anna', 'cleo']);
  });

  it('tells a guest each time its link opens, but not that it is open already (#2121)', async () => {
    const { device, openStar, linkGuest } = setup();
    const anna = device('anna');
    openStar();
    const first = await linkGuest(anna);
    let told = 0;
    const stop = anna.transport.onBack?.(() => (told += 1));
    expect(told).toBe(0);
    first.close();
    expect(told).toBe(0);
    // Scanned again: another link, another star.
    const second = await linkGuest(anna);
    expect(told).toBe(1);
    stop?.();
    second.close();
    await linkGuest(anna);
    expect(told).toBe(1);
  });

  it('lets a broker guest and a star guest play in one room (mixed room)', async () => {
    const { host, device, openStar, linkGuest } = setup();
    const anna = device('anna');
    const cleo = device('cleo');
    openStar();
    await linkGuest(anna);

    cleo.transport.publish('game', action('cleo', 1));
    anna.transport.publish('game', action('anna', 2));
    host.transport.publish('game', state(3));

    const all = [action('cleo', 1), action('anna', 2), state(3)];
    expect(host.got).toEqual(all);
    expect(anna.got).toEqual(all);
    expect(cleo.got).toEqual(all);
  });

  it('relays between two star guests and keeps addressed messages off the brokers', async () => {
    const { brokers, host, device, openStar, linkGuest } = setup();
    const anna = device('anna');
    const ben = device('ben');
    openStar();
    await linkGuest(anna);
    await linkGuest(ben);
    const before = brokers.published.length;

    anna.transport.publish('game', { kind: 'marker', from: 'anna', to: 'ben' });
    anna.transport.publish('game', { kind: 'action', from: 'anna', to: 'host' });
    expect(ben.got).toEqual([{ kind: 'marker', from: 'anna', to: 'ben' }]);
    // The host hears everything, as every device does on the brokers; readers filter by `to`.
    expect(host.got).toHaveLength(2);
    expect(brokers.published.slice(before)).toEqual([]);
  });

  it('uses the brokers until the scanned link is open', async () => {
    const { host, device, openStar } = setup();
    const anna = device('anna');
    openStar();
    const never = { send: () => undefined, onMessage: () => () => undefined };
    setRoomStar(anna.roomId, { role: 'guest', link: never, selfId: 'anna', isOpen: () => false });
    anna.transport.publish('game', action('anna', 1));
    host.transport.publish('game', state(2));
    expect(host.got).toEqual([action('anna', 1), state(2)]);
    expect(anna.got).toEqual([action('anna', 1), state(2)]);
  });

  it('gives a guest that links later the state published before the star existed', async () => {
    const { host, device, openStar, linkGuest } = setup();
    host.transport.publish('game', state(1));
    host.transport.publish('game', state(2));
    openStar();
    const anna = device('anna');
    anna.got.length = 0; // what the brokers retained is not modelled here
    await linkGuest(anna);
    expect(anna.got).toEqual([state(2)]);
  });

  it('gives a guest that links later the last views of a sealed game, but no mirror', async () => {
    const { host, device, openStar, linkGuest } = setup();
    openStar();
    const views = { kind: 'views', from: 'host', rev: 4 };
    host.transport.publish('game', views);
    host.transport.publish('game', { kind: 'mirror', from: 'host', to: 'ben', rev: 4 });
    const anna = device('anna');
    await linkGuest(anna);
    await expect.poll(() => anna.got).toEqual([views]);
  });

  it('falls back to the brokers when the guest loses its link, without a new subscribe', async () => {
    const { host, device, openStar, linkGuest } = setup();
    const anna = device('anna');
    openStar();
    const link = await linkGuest(anna);
    link.close();

    anna.transport.publish('game', action('anna', 1));
    host.transport.publish('game', state(2));
    expect(host.got).toEqual([action('anna', 1), state(2)]);
    expect(anna.got).toEqual([action('anna', 1), state(2)]);
  });

  it('applies a star that was named before the transport was first used', async () => {
    const { host, openStar } = setup();
    openStar();
    setRoomStar(host.roomId, null);
    host.transport.publish('game', state(1));
    expect(host.got).toEqual([state(1)]);
    host.stop();
    host.transport.publish('game', state(2));
    expect(host.got).toEqual([state(1)]);
  });

  it('leaves a linked guest’s own publishes to the caller when guestEcho is off', () => {
    const sent: unknown[] = [];
    const link = { send: (data: unknown) => sent.push(data), onMessage: () => () => undefined };
    const none = { publish: () => undefined, subscribe: () => () => undefined };
    rooms += 1;
    const roomId = `R${rooms}#echo`;
    const quiet = createStarAwareTransport(roomId, none, none, { guestEcho: false });
    const loud = createStarAwareTransport(roomId, none, none);
    const quietGot: unknown[] = [];
    const loudGot: unknown[] = [];
    quiet.subscribe('lobby', (msg) => quietGot.push(msg));
    loud.subscribe('game', (msg) => loudGot.push(msg));
    setRoomStar(roomId, { role: 'guest', link, selfId: 'anna', isOpen: () => true });

    quiet.publish('lobby', { n: 1 });
    loud.publish('game', { n: 2 });
    expect(sent).toHaveLength(2);
    expect(quietGot).toEqual([]);
    expect(loudGot).toEqual([{ n: 2 }]);
  });

  it('is refusing until the refused channel gets a message through again', () => {
    let accept = false;
    const link = { send: () => accept, onMessage: () => () => undefined };
    const none = { publish: () => undefined, subscribe: () => () => undefined };
    rooms += 1;
    const roomId = `R${rooms}#refused`;
    const t = createStarAwareTransport(roomId, none, none);
    setRoomStar(roomId, { role: 'guest', link, selfId: 'anna', isOpen: () => true });

    t.publish('game', { n: 1 });
    expect(isRoomStarRefusing(roomId)).toBe(true);
    accept = true;
    t.publish('game_live', { n: 2 });
    expect(isRoomStarRefusing(roomId)).toBe(true);
    t.publish('game', { n: 3 });
    expect(isRoomStarRefusing(roomId)).toBe(false);
  });
});
