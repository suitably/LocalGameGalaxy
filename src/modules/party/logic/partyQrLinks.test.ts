import { afterEach, describe, expect, it, vi } from 'vitest';
import { FakeNetwork } from '../../../lib/webrtc/qrLink/fakePeerConnection';
import { isRoomStarConnected } from '../../room-game';
import {
  closePartyQrLinks,
  currentPartyQrGuest,
  lostPartyQrLink,
  openPartyQrHost,
  startPartyQrGuest,
} from './partyQrLinks';

vi.mock('mqtt', async () => (await import('../../sync/testing/fakeMqttBroker')).fakeMqttModule);

afterEach(() => closePartyQrLinks());

/** Host and guest run in one process, so they use different room ids for the same party. */
const offerOf = async (host: ReturnType<typeof openPartyQrHost>) => {
  await vi.waitFor(() => expect(host.getSnapshot().offer).not.toBeNull());
  return host.getSnapshot().offer!;
};

describe('party QR links', () => {
  it('connects a guest with one offer and one scanned answer, then shows a fresh offer', async () => {
    const network = new FakeNetwork();
    const host = openPartyQrHost('QRH1', 'host', network.createPeer);
    expect(isRoomStarConnected('QRH1')).toBe(true);
    const first = await offerOf(host);

    const guest = startPartyQrGuest('QRG1', 'anna', first, network.createPeer);
    expect(currentPartyQrGuest('QRG1')).toBe(guest);
    await vi.waitFor(() => expect(guest.getSnapshot().answerText).toMatch(/^nxa1\./));
    expect(guest.getSnapshot().state).toBe('connecting');
    expect(isRoomStarConnected('QRG1')).toBe(false);

    expect(await host.acceptScan(guest.getSnapshot().answerText!)).toBe('accepted');
    expect(guest.getSnapshot().state).toBe('open');
    expect(isRoomStarConnected('QRG1')).toBe(true);
    expect(host.getSnapshot().guests).toBe(1);
    const second = await offerOf(host);
    expect(second.offerId).not.toBe(first.offerId);
  });

  it('tells an answer code from other QR codes and refuses a used one', async () => {
    const network = new FakeNetwork();
    const host = openPartyQrHost('QRH2', 'host', network.createPeer);
    const offer = await offerOf(host);
    const guest = startPartyQrGuest('QRG2', 'anna', offer, network.createPeer);
    await vi.waitFor(() => expect(guest.getSnapshot().answerText).not.toBeNull());
    const text = guest.getSnapshot().answerText!;

    expect(await host.acceptScan('https://example.org/#/party?room=X')).toBe('not-an-answer');
    expect(await host.acceptScan(text)).toBe('accepted');
    expect(await host.acceptScan(text)).toBe('refused');
  });

  it('reports a guest whose offer cannot be answered', async () => {
    const network = new FakeNetwork();
    const guest = startPartyQrGuest(
      'QRG3',
      'anna',
      { offerId: 'qr_x', packed: 'garbage' },
      network.createPeer,
    );
    await vi.waitFor(() => expect(guest.getSnapshot().state).toBe('failed'));
    expect(guest.getSnapshot().answerText).toBeNull();
  });

  it('keeps one host per room and counts a guest that leaves', async () => {
    const network = new FakeNetwork();
    const host = openPartyQrHost('QRH4', 'host', network.createPeer);
    expect(openPartyQrHost('QRH4', 'host', network.createPeer)).toBe(host);
    const guest = startPartyQrGuest('QRG4', 'anna', await offerOf(host), network.createPeer);
    await vi.waitFor(() => expect(guest.getSnapshot().answerText).not.toBeNull());
    await host.acceptScan(guest.getSnapshot().answerText!);
    const changes = vi.fn();
    host.subscribe(changes);

    guest.dispose();
    expect(host.getSnapshot().guests).toBe(0);
    expect(changes).toHaveBeenCalled();
    expect(isRoomStarConnected('QRG4')).toBe(false);

    const other = openPartyQrHost('QRH5', 'host', network.createPeer);
    expect(other).not.toBe(host);
    expect(isRoomStarConnected('QRH4')).toBe(false);
  });

  it('asks before the host leaves the page while guests are connected, and tells a lost link', async () => {
    const listeners = new Set<unknown>();
    vi.stubGlobal('window', {
      addEventListener: (_type: string, fn: unknown) => listeners.add(fn),
      removeEventListener: (_type: string, fn: unknown) => listeners.delete(fn),
    });
    const network = new FakeNetwork();
    const host = openPartyQrHost('QRH6', 'host', network.createPeer);
    const guest = startPartyQrGuest('QRG6', 'anna', await offerOf(host), network.createPeer);
    await vi.waitFor(() => expect(guest.getSnapshot().answerText).not.toBeNull());
    expect(listeners.size).toBe(0);
    await host.acceptScan(guest.getSnapshot().answerText!);
    expect(listeners.size).toBe(1);
    expect(lostPartyQrLink('QRG6')).toBe(false);

    network.peers[1].loseConnection(); // the guest's side fails without a close
    expect(lostPartyQrLink('QRG6')).toBe(true);
    expect(listeners.size).toBe(0);
    vi.unstubAllGlobals();
  });
});
