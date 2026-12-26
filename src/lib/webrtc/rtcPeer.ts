import Peer from '@thaunknown/simple-peer/lite.js';

/**
 * The WebRTC data connection between host and phone: `@thaunknown/simple-peer`, the maintained
 * fork `bittorrent-tracker` uses too, in the same build (`lite.js`), so one copy is bundled.
 *
 * The fork (10.1.2) ends itself without `close` and without `destroyed` when the other side goes
 * away or an error occurs: its `__destroy` skips the stream base. Reconnecting and the host's
 * roster depend on `close`, so every end takes the public `destroy` here: `error` (if any), then
 * `close`. `rtcPeer.test.ts` runs this against the real package.
 */
export class RtcPeer extends Peer {
  override __destroy(err?: Error): void {
    this.destroy(err);
  }
}
