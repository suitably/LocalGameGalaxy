/**
 * The room listener inside the Android app [ID: LIB-COMPANION-NATIVE-ROOM-LISTENER]
 * (ADR-0014 path A; native side: `RoomListenerPlugin.java`).
 *
 * The app starts the listener itself, so there is no companion server and no WebSocket: the
 * plugin carries the same frames, and `NativeListenerSocket` looks like the WebSocket to
 * `ListenerHostLink`. The listener runs while such a socket is open.
 */
import { Capacitor, registerPlugin, type PluginListenerHandle } from '@capacitor/core';
import { localId } from '../secureRandom';
import { parseListenerJoin, type RoomListenerAccess } from './roomListenerJoin';

interface RoomListenerPlugin {
  /** `{ available, udpPort, certHash, addresses }`; does not leave the listener running. */
  describe(): Promise<unknown>;
  connect(options: { connection: string }): Promise<void>;
  send(options: { connection: string; data: string }): Promise<void>;
  disconnect(options: { connection: string }): Promise<void>;
  addListener(
    event: 'frame',
    listener: (event: { connection: string; data: string }) => void,
  ): Promise<PluginListenerHandle>;
  addListener(
    event: 'closed',
    listener: (event: { connection: string }) => void,
  ): Promise<PluginListenerHandle>;
}

const RoomListener = registerPlugin<RoomListenerPlugin>('RoomListener');

/** One connection of this page to the listener; events as a WebSocket sends them. */
class NativeListenerSocket extends EventTarget {
  /** Tells this connection's events from those of an earlier one. */
  private readonly connection = localId();
  private readonly handles: Promise<PluginListenerHandle>[];
  private state: 'connecting' | 'open' | 'closed' = 'connecting';

  constructor() {
    super();
    // The plugin handles calls in order: both listeners exist before the connection does.
    this.handles = [
      RoomListener.addListener('frame', ({ connection, data }) => {
        if (connection !== this.connection) return;
        this.opened(); // the first frame can overtake the answer to `connect`
        if (this.state === 'open') this.dispatchEvent(new MessageEvent('message', { data }));
      }),
      RoomListener.addListener('closed', ({ connection }) => {
        if (connection === this.connection) this.ended();
      }),
    ];
    RoomListener.connect({ connection: this.connection }).then(
      () => this.opened(),
      () => this.ended(),
    );
  }

  send(data: string): void {
    // A listener that is gone reports `closed`.
    RoomListener.send({ connection: this.connection, data }).catch(() => undefined);
  }

  close(): void {
    if (this.state === 'closed') return;
    RoomListener.disconnect({ connection: this.connection }).catch(() => undefined);
    this.ended();
  }

  private opened(): void {
    if (this.state !== 'connecting') return;
    this.state = 'open';
    this.dispatchEvent(new Event('open'));
  }

  private ended(): void {
    if (this.state === 'closed') return;
    this.state = 'closed';
    for (const handle of this.handles) {
      handle.then((listener) => listener.remove()).catch(() => undefined);
    }
    this.dispatchEvent(new Event('close'));
  }
}

/** The app's own room listener; null in a browser and in an app without it. */
export async function fetchNativeRoomListener(): Promise<RoomListenerAccess | null> {
  if (!Capacitor.isNativePlatform()) return null;
  try {
    const join = parseListenerJoin(await RoomListener.describe());
    if (!join) return null;
    return {
      join,
      controlUrl: 'native:room-listener',
      createSocket: () => new NativeListenerSocket(),
    };
  } catch {
    return null; // an APK built before the plugin
  }
}
