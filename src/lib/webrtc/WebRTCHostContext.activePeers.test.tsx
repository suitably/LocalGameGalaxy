// @vitest-environment happy-dom
import { act, useLayoutEffect } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { WebRTCHostProvider } from './WebRTCHostContext';
import type { RemotePeerBase, WebRTCHostManagerCallbacks } from './hostManagerTypes';
import { useWebRTCHost, type WebRTCHostContextType } from './webRTCHostContextCore';

Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });

const STORED = 'melodiq_active_peer_ids';

let root: Root;
let callbacks: WebRTCHostManagerCallbacks<RemotePeerBase>;
let host: WebRTCHostContextType;

function Probe() {
  const value = useWebRTCHost();
  useLayoutEffect(() => {
    host = value;
  }, [value]);
  return null;
}

function startHost() {
  const createManager = (
    _partyId: string,
    _trackerUrls: string[],
    given: WebRTCHostManagerCallbacks<RemotePeerBase>,
  ) => {
    callbacks = given;
    return { start: () => Promise.resolve(), stop: () => {}, broadcast: () => {} } as never;
  };
  act(() =>
    root.render(
      <WebRTCHostProvider gameId="melodiq" createManager={createManager} partyId="ABCD">
        <Probe />
      </WebRTCHostProvider>,
    ),
  );
  act(() => void vi.advanceTimersByTime(600));
}

/** A phone opens a connection, which gets a new peer id every time, and identifies itself. */
function joinPhone(peerId: string, deviceId: string) {
  const peer = { connected: true, bufferSize: 0, send: () => {}, destroy: () => {} };
  act(() => {
    callbacks.onPeerCreated?.(peerId, { peer, peerId, name: 'Phone 1' });
    callbacks.onPeerConnected?.(peerId, 'Phone 1');
    callbacks.onPeerUpdated?.(peerId, 'Ada', 10, 'c', deviceId);
  });
}

function dropPhone(peerId: string) {
  act(() => {
    callbacks.onPeerRemoved?.(peerId, {} as RemotePeerBase);
    callbacks.onPeerDisconnected?.(peerId);
  });
}

const ids = (peers: RemotePeerBase[]) => peers.map((p) => p.peerId);

describe('WebRTCHostProvider active peers (#1458)', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    localStorage.clear();
    // The provider asks the companion server for its tracker settings; there is none here
    vi.stubGlobal('fetch', () => Promise.resolve(new Response('{}')));
    root = createRoot(document.createElement('div'));
  });

  afterEach(() => {
    act(() => root.unmount());
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  it('stores nothing about connections, however often a phone reconnects', () => {
    startHost();
    for (let i = 0; i < 5; i++) {
      joinPhone(`peer-${i}`, 'ada');
      expect(ids(host.activePeers)).toEqual([`peer-${i}`]);
      dropPhone(`peer-${i}`);
    }
    expect(localStorage.getItem(STORED)).toBeNull();
  });

  it.each([['["old-1","old-2"]'], ['{}'], ['"text"'], ['not json']])(
    'takes the first phone and removes the list an older version stored: %s',
    (stored) => {
      localStorage.setItem(STORED, stored);
      startHost();
      joinPhone('p1', 'ada');
      expect(ids(host.activePeers)).toEqual(['p1']);
      expect(localStorage.getItem(STORED)).toBeNull();
    },
  );

  it('keeps a phone that was switched off out of the players when it reconnects', () => {
    startHost();
    joinPhone('p1', 'ada');
    joinPhone('p2', 'bob');
    act(() => host.togglePeerActive('p1'));
    expect(ids(host.activePeers)).toEqual(['p2']);
    expect(ids(host.inactivePeers)).toEqual(['p1']);

    dropPhone('p1');
    joinPhone('p3', 'ada');
    expect(ids(host.activePeers)).toEqual(['p2']);
    expect(ids(host.inactivePeers)).toEqual(['p3']);

    act(() => callbacks.onMessage?.('p3', { type: 'roster.toggle' }));
    expect(ids(host.activePeers)).toEqual(['p2', 'p3']);
  });
});
