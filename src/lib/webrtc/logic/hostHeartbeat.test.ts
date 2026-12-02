import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { HostHeartbeat } from './hostHeartbeat';
import { HEARTBEAT_CHECK_MS, PEER_TIMEOUT_MS, PING_INTERVAL_MS } from '../heartbeat';

describe('HostHeartbeat', () => {
  const peers = new Set<string>();
  const dropPeer = vi.fn((id: string) => peers.delete(id));
  const broadcastPing = vi.fn();
  let heartbeat: HostHeartbeat;

  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(1_000_000);
    peers.clear();
    dropPeer.mockClear();
    broadcastPing.mockClear();
    heartbeat = new HostHeartbeat({ peerIds: () => [...peers], dropPeer, broadcastPing });
  });

  afterEach(() => {
    heartbeat.stop();
    vi.useRealTimers();
  });

  const track = (id: string) => {
    peers.add(id);
    heartbeat.track(id);
  };

  it('pings at once and then every PING_INTERVAL_MS', () => {
    track('a');
    vi.advanceTimersByTime(HEARTBEAT_CHECK_MS);
    expect(broadcastPing).toHaveBeenCalledTimes(1);
    expect(broadcastPing).toHaveBeenLastCalledWith({ type: 'ping', t: Date.now() });
    vi.advanceTimersByTime(PING_INTERVAL_MS);
    expect(broadcastPing).toHaveBeenCalledTimes(2);
  });

  it('drops a peer that stayed silent for PEER_TIMEOUT_MS, keeps one that was heard', () => {
    track('silent');
    track('chatty');
    vi.advanceTimersByTime(PEER_TIMEOUT_MS - HEARTBEAT_CHECK_MS);
    heartbeat.heardFrom('chatty');
    vi.advanceTimersByTime(HEARTBEAT_CHECK_MS);
    expect(dropPeer).toHaveBeenCalledTimes(1);
    expect(dropPeer).toHaveBeenCalledWith('silent');
  });

  it('smooths the round trip from pongs and forgets it with the peer', () => {
    track('a');
    expect(heartbeat.getRttMs('a')).toBeNull();
    heartbeat.recordPong('a', Date.now() - 40);
    expect(heartbeat.getRttMs('a')).toBe(40);
    heartbeat.recordPong('a', Date.now() - 80);
    expect(heartbeat.getRttMs('a')).toBe(50);
    heartbeat.recordPong('a', Date.now() + 10_000); // negative sample is ignored
    expect(heartbeat.getRttMs('a')).toBe(50);
    heartbeat.forget('a');
    expect(heartbeat.getRttMs('a')).toBeNull();
  });

  it('stop ends the timer and clears the state', () => {
    track('a');
    heartbeat.recordPong('a', Date.now() - 10);
    heartbeat.stop();
    vi.advanceTimersByTime(PING_INTERVAL_MS * 3);
    expect(broadcastPing).not.toHaveBeenCalled();
    expect(heartbeat.getRttMs('a')).toBeNull();
  });
});
