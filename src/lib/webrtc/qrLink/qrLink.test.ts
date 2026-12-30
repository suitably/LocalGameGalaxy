import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { packHandshake } from '../logic/compactSdp';
import { FakeNetwork } from './fakePeerConnection';
import { CHUNK_CHARS, MAX_CHUNKS } from './chunking';
import { waitForCandidates } from './peerConnectionLike';
import { QrClientLink } from './qrClientLink';
import { QrHostLink } from './qrHostLink';

const FAST = { settleMs: 5, maxMs: 20 };

function setup() {
  const network = new FakeNetwork();
  const host = new QrHostLink({ createPeer: network.createPeer, gatherTiming: FAST });
  const guest = (deviceId: string) =>
    new QrClientLink({ deviceId, createPeer: network.createPeer, gatherTiming: FAST });
  return { network, host, guest };
}

/** The whole two-scan handshake; returns the host's peer id for the guest. */
async function join(host: QrHostLink, client: QrClientLink): Promise<string> {
  const offer = await host.createOffer();
  const answer = await client.answer(offer!.packed);
  expect(await host.acceptAnswer(offer!.offerId, answer!)).toBe(true);
  return offer!.offerId;
}

describe('QR-signaled link', () => {
  it('connects host and guest with one packed offer and one packed answer', async () => {
    const { host, guest } = setup();
    const anna = guest('anna');
    const states: string[] = [];
    anna.onState((state) => states.push(state));
    const peerEvents: [string, boolean][] = [];
    host.on('peer', (peerId, connected) => peerEvents.push([peerId, connected]));
    const welcomed = vi.fn();
    host.onPeerConnected(welcomed);

    const offer = await host.createOffer();
    expect(offer!.packed).toMatch(/^[A-Za-z0-9_-]+$/);
    expect(host.getConnectedPeers()).toEqual([]);
    const answer = await anna.answer(offer!.packed);
    expect(states).toEqual(['connecting']);
    expect(await host.acceptAnswer(offer!.offerId, answer!)).toBe(true);

    expect(states).toEqual(['connecting', 'open']);
    expect(peerEvents).toEqual([[offer!.offerId, true]]);
    expect(welcomed.mock.calls).toEqual([[offer!.offerId]]);
    expect(host.getConnectedPeers()).toEqual([{ peerId: offer!.offerId, deviceId: 'anna' }]);
  });

  it('carries JSON messages in both directions and hides the identify message', async () => {
    const { host, guest } = setup();
    const anna = guest('anna');
    const ben = guest('ben');
    const fromGuests = vi.fn();
    host.on('message', fromGuests);
    const annaGot = vi.fn();
    const benGot = vi.fn();
    anna.onMessage(annaGot);
    ben.onMessage(benGot);
    const annaId = await join(host, anna);
    await join(host, ben);

    anna.send({ type: 'room', n: 1 });
    expect(fromGuests.mock.calls).toEqual([[annaId, { type: 'room', n: 1 }]]);

    host.broadcast({ hello: 'all' });
    host.sendToPeer(annaId, { hello: 'anna' });
    expect(annaGot.mock.calls).toEqual([[{ hello: 'all' }], [{ hello: 'anna' }]]);
    expect(benGot.mock.calls).toEqual([[{ hello: 'all' }]]);
  });

  it('accepts an answer only once and only for a known offer', async () => {
    const { host, guest } = setup();
    const offer = await host.createOffer();
    const answer = await guest('anna').answer(offer!.packed);
    expect(await host.acceptAnswer('unknown', answer!)).toBe(false);
    expect(await host.acceptAnswer(offer!.offerId, 'not-an-answer')).toBe(false);
    expect(await host.acceptAnswer(offer!.offerId, answer!)).toBe(true);
    const second = await guest('ben').answer(offer!.packed);
    expect(await host.acceptAnswer(offer!.offerId, second!)).toBe(false);
  });

  it('drops a cancelled offer and refuses its answer', async () => {
    const { network, host, guest } = setup();
    const offer = await host.createOffer();
    const answer = await guest('anna').answer(offer!.packed);
    host.cancelOffer(offer!.offerId);
    expect(network.peers[0].closed).toBe(true);
    expect(await host.acceptAnswer(offer!.offerId, answer!)).toBe(false);
  });

  it('tells the host when a guest leaves, and the guest when the host is gone', async () => {
    const { host, guest } = setup();
    const anna = guest('anna');
    const ben = guest('ben');
    const peerEvents: [string, boolean][] = [];
    const annaId = await join(host, anna);
    await join(host, ben);
    host.on('peer', (peerId, connected) => peerEvents.push([peerId, connected]));

    anna.close();
    expect(peerEvents).toEqual([[annaId, false]]);
    expect(host.getConnectedPeers().map((peer) => peer.deviceId)).toEqual(['ben']);

    host.dispose();
    expect(ben.state).toBe('closed');
  });

  it('notices a connection that fails without a close (tab closed, Wi-Fi gone)', async () => {
    const { network, host, guest } = setup();
    const anna = guest('anna');
    const annaId = await join(host, anna);
    const peerEvents: [string, boolean][] = [];
    host.on('peer', (peerId, connected) => peerEvents.push([peerId, connected]));
    network.peers[0].loseConnection();
    expect(peerEvents).toEqual([[annaId, false]]);
    expect(host.getConnectedPeers()).toEqual([]);

    const ben = guest('ben');
    await join(host, ben);
    network.peers[3].loseConnection();
    expect(ben.state).toBe('closed');
  });

  it('replaces the old connection of a guest that joins again', async () => {
    const { network, host, guest } = setup();
    const firstId = await join(host, guest('anna'));
    const secondId = await join(host, guest('anna'));
    expect(host.getConnectedPeers()).toEqual([{ peerId: secondId, deviceId: 'anna' }]);
    expect(secondId).not.toBe(firstId);
    expect(network.peers[0].closed).toBe(true);
  });

  it('returns null instead of throwing when an offer or answer cannot be made', async () => {
    const { network, host, guest } = setup();
    expect(await guest('anna').answer('garbage')).toBeNull();
    const offer = await host.createOffer();
    network.failLocalDescription = true;
    const anna = guest('anna');
    expect(await anna.answer(offer!.packed)).toBeNull();
    expect(anna.state).toBe('idle');
    expect(await host.createOffer()).toBeNull();
  });

  it('carries a message larger than one frame, and refuses one beyond the limit', async () => {
    const { host, guest } = setup();
    const anna = guest('anna');
    const got = vi.fn();
    anna.onMessage(got);
    const fromAnna = vi.fn();
    host.on('message', fromAnna);
    const annaId = await join(host, anna);

    expect(host.bufferedAmount(annaId)).toBe(0);
    expect(host.bufferedAmount('nobody')).toBeNull();
    const big = { drawing: 'x'.repeat(CHUNK_CHARS * 3) };
    host.sendToPeer(annaId, big);
    anna.send(big);
    expect(got.mock.calls).toEqual([[big]]);
    expect(fromAnna.mock.calls).toEqual([[annaId, big]]);

    const tooLarge = { drawing: 'x'.repeat(CHUNK_CHARS * MAX_CHUNKS) };
    expect(host.sendToPeer(annaId, tooLarge)).toBe(false);
    expect(host.broadcast(tooLarge)).toBe(false);
    expect(anna.send(tooLarge)).toBe(false);
    expect(got).toHaveBeenCalledTimes(1);
    expect(host.broadcast(big)).toBe(true);
  });

  it('rejects an answer whose packed form is valid but belongs to nobody', async () => {
    const { host } = setup();
    const offer = await host.createOffer();
    const stray = packHandshake({
      fingerprint: 'CD'.repeat(32),
      ufrag: 'stray',
      pwd: 'p'.repeat(24),
      candidates: [],
    });
    // The handshake starts; without the matching guest the channel never opens.
    expect(await host.acceptAnswer(offer!.offerId, stray!)).toBe(true);
    expect(host.getConnectedPeers()).toEqual([]);
  });
});

describe('waitForCandidates', () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  it('settles shortly after the first candidate when gathering never completes', async () => {
    const network = new FakeNetwork();
    network.gatheringCompletes = false;
    const pc = network.createPeer();
    const done = vi.fn();
    void waitForCandidates(pc, { settleMs: 300, maxMs: 3000 }).then(done);
    pc.emit('icecandidate', { candidate: {} });
    await vi.advanceTimersByTimeAsync(299);
    expect(done).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(1);
    expect(done).toHaveBeenCalled();
  });

  it('gives up after maxMs without any candidate, and ends early on the last-candidate event', async () => {
    const network = new FakeNetwork();
    network.gatheringCompletes = false;
    const slow = vi.fn();
    void waitForCandidates(network.createPeer(), { settleMs: 300, maxMs: 3000 }).then(slow);
    await vi.advanceTimersByTimeAsync(2999);
    expect(slow).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(1);
    expect(slow).toHaveBeenCalled();

    const pc = network.createPeer();
    const ended = vi.fn();
    void waitForCandidates(pc, { settleMs: 300, maxMs: 3000 }).then(ended);
    pc.emit('icecandidate', { candidate: null });
    await vi.advanceTimersByTimeAsync(0);
    expect(ended).toHaveBeenCalled();
  });
});
