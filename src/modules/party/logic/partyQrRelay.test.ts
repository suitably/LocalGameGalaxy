import { afterEach, describe, expect, it, vi } from 'vitest';
import { FakeNetwork } from '../../../lib/webrtc/qrLink/fakePeerConnection';
import { createMemoryTransport } from '../../room-game';
import { PartyQrGuest, PartyQrHost } from './partyQrLinks';
import { createPartyQrRelayClient, servePartyQrRelay } from './partyQrRelay';

vi.mock('mqtt', async () => (await import('../../sync/testing/fakeMqttBroker')).fakeMqttModule);

afterEach(() => vi.useRealTimers());

let n = 0;
const newId = () => `rq_${(n += 1)}`;

describe('party QR relay', () => {
  it('lets a participant add a player: offer from the host, answer back to the host', async () => {
    const network = new FakeNetwork();
    const wire = createMemoryTransport(); // host and participant hear each other on it
    const host = new PartyQrHost('RLH1', 'host', network.createPeer, wire);
    const relay = createPartyQrRelayClient('RLH1', 'anna', () => 'host', wire, newId);

    const offer = await relay.requestOffer();
    expect(offer).not.toBeNull();
    await vi.waitFor(() => expect(host.getSnapshot().offer).not.toBeNull());
    expect(offer!.offerId).not.toBe(host.getSnapshot().offer!.offerId);

    const ben = new PartyQrGuest('RLG1', 'ben', offer!, network.createPeer);
    await vi.waitFor(() => expect(ben.getSnapshot().answerText).not.toBeNull());
    expect(await relay.sendAnswer(ben.getSnapshot().answerText!)).toBe('accepted');
    expect(ben.getSnapshot().state).toBe('open');
    expect(host.getSnapshot().guests).toBe(1);

    expect(await relay.sendAnswer(ben.getSnapshot().answerText!)).toBe('refused');
    expect(await relay.sendAnswer('some other qr code')).toBe('not-an-answer');
    relay.stop();
    ben.dispose();
    host.dispose();
  });

  it('ignores relay messages addressed to someone else', async () => {
    const wire = createMemoryTransport();
    const hostSide = { createRelayOffer: vi.fn(), acceptScan: vi.fn() };
    const stop = servePartyQrRelay('RLH2', 'host', hostSide, wire);
    wire.publish('qrjoin_RLH2', { kind: 'offer-request', from: 'anna', to: 'other', reqId: 'x' });
    wire.publish('qrjoin_RLH2', { kind: 'unknown', from: 'anna', to: 'host', reqId: 'x' });
    wire.publish('qrjoin_RLH2', 'text');
    expect(hostSide.createRelayOffer).not.toHaveBeenCalled();
    stop();
  });

  it('gives up when there is no host or the host does not answer', async () => {
    vi.useFakeTimers();
    const wire = createMemoryTransport();
    const noHost = createPartyQrRelayClient('RLH3', 'anna', () => null, wire, newId);
    expect(await noHost.requestOffer()).toBeNull();

    const silent = createPartyQrRelayClient('RLH3', 'anna', () => 'host', wire, newId);
    const offer = silent.requestOffer();
    const result = silent.sendAnswer('nxa1.a.b');
    await vi.advanceTimersByTimeAsync(8000);
    expect(await offer).toBeNull();
    expect(await result).toBe('refused');
  });
});
