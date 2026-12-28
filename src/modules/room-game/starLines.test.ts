import { describe, expect, it, vi } from 'vitest';
import type { PeerHostLike } from './peerTransport';
import { addRoomStarHost, setRoomStar } from './roomStar';
import { followStarGuestLines, followStarHostLines, type StarHostLines } from './starLines';

type MessageFn = (peerId: string, data: unknown) => void;

function fakeManager() {
  const messages = new Set<MessageFn>();
  const gone = new Set<(peerId: string) => void>();
  const manager = {
    on: (_event: 'message', fn: MessageFn) => (messages.add(fn), () => void messages.delete(fn)),
    onPeerDisconnected: (fn: (id: string) => void) => (gone.add(fn), () => void gone.delete(fn)),
    sendToPeer: vi.fn((): unknown => true),
    bufferedAmount: () => 7,
    broadcast: vi.fn(),
    getConnectedPeers: () => [{ peerId: 'a', deviceId: 'dev-a' }],
  } satisfies PeerHostLike;
  return {
    manager,
    receive: (data: unknown) => messages.forEach((fn) => fn('a', data)),
    leave: () => gone.forEach((fn) => fn('a')),
  };
}

describe('host lines', () => {
  it('serves the star while there is one, only with lines of its app', () => {
    const { manager, receive, leave } = fakeManager();
    const got: string[] = [];
    const gone: string[] = [];
    const stopped = vi.fn();
    let lines: StarHostLines | undefined;
    const stop = followStarHostLines('L1', 'melodiq', (current) => {
      lines = current;
      current.onLine((peerId, line) => got.push(`${peerId} ${line}`));
      current.onGone((peerId) => gone.push(peerId));
      return stopped;
    });
    expect(lines).toBeUndefined();

    const removeHost = addRoomStarHost('L1', 'host', manager);
    receive({ type: 'lines', app: 'melodiq', line: 'x' });
    receive({ type: 'lines', app: 'other', line: 'y' });
    receive({ type: 'room', channel: 'c', msg: {} });
    expect(got).toEqual(['1:a x']);
    expect(lines?.deviceIdOf('1:a')).toBe('dev-a');
    expect(lines?.bufferedAmount('1:a')).toBe(7);
    expect(lines?.sendLine('1:a', 'z')).toBe(true);
    expect(manager.sendToPeer).toHaveBeenLastCalledWith('a', {
      type: 'lines',
      app: 'melodiq',
      line: 'z',
    });
    manager.sendToPeer.mockReturnValueOnce(false);
    expect(lines?.sendLine('1:a', 'refused')).toBe(false);
    leave();
    expect(gone).toEqual(['1:a']);

    removeHost();
    expect(stopped).toHaveBeenCalledTimes(1);
    stop();
    expect(stopped).toHaveBeenCalledTimes(1);
  });

  it('never forwards lines to the other phones', () => {
    const { manager, receive } = fakeManager();
    const removeHost = addRoomStarHost('L2', 'host', manager);
    receive({ type: 'lines', app: 'melodiq', line: 'x' });
    expect(manager.sendToPeer).not.toHaveBeenCalled();
    expect(manager.broadcast).not.toHaveBeenCalled();
    removeHost();
  });
});

describe('guest lines', () => {
  it('serves while the link is open and ends when it closes or the star is dropped', () => {
    let open = false;
    const changes = new Set<() => void>();
    const setOpen = (value: boolean) => {
      open = value;
      changes.forEach((fn) => fn());
    };
    const received = new Set<(data: unknown) => void>();
    const link = {
      send: vi.fn(),
      onMessage: (fn: (data: unknown) => void) => (
        received.add(fn),
        () => void received.delete(fn)
      ),
    };
    const got: string[] = [];
    const events: string[] = [];
    const stop = followStarGuestLines('G1', 'melodiq', (lines) => {
      events.push('start');
      lines.sendLine('hi');
      const stopLines = lines.onLine((line) => got.push(line));
      return () => {
        stopLines();
        events.push('stop');
      };
    });
    setRoomStar('G1', {
      role: 'guest',
      link,
      selfId: 'g',
      isOpen: () => open,
      onOpenChange: (fn) => (changes.add(fn), () => void changes.delete(fn)),
    });
    expect(events).toEqual([]);
    setOpen(true);
    setOpen(true);
    expect(link.send).toHaveBeenCalledExactlyOnceWith({
      type: 'lines',
      app: 'melodiq',
      line: 'hi',
    });
    received.forEach((fn) => fn({ type: 'lines', app: 'melodiq', line: 'yo' }));
    expect(got).toEqual(['yo']);
    setOpen(false);
    setOpen(true);
    setRoomStar('G1', null);
    expect(events).toEqual(['start', 'stop', 'start', 'stop']);
    stop();
    expect(changes.size).toBe(0);
  });
});
