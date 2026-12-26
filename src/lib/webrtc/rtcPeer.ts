import Peer, { type SignalData } from '@thaunknown/simple-peer/lite.js';

/**
 * The fork (10.1.2) ends itself without `close` and without `destroyed` when the other side goes
 * away or an error occurs: its `__destroy` skips the stream base. Reconnecting, the host's roster
 * and the cleanup of a tracker channel depend on `close`, so every end takes the public `destroy`
 * here: `error` (if any), then `close`.
 *
 * Corrected on the prototype, because `bittorrent-tracker` creates its peers itself (#2174).
 * Whoever runs a tracker client therefore imports this file. `rtcPeer.test.ts` runs both kinds of
 * peer against the real packages.
 */
Peer.prototype.__destroy = function (this: Peer, err?: Error) {
  this.destroy(err);
};

/**
 * `destroy` ends the peer a moment later, the fork's `__destroy` did at once: a peer the browser
 * refused (too many connections, a bad STUN URL) has no connection to signal. The tracker client
 * signals it right after creating it, and an exception there would stop its socket.
 */
const { signal } = Peer.prototype;
Peer.prototype.signal = function (this: Peer, data: SignalData) {
  if (!this.destroying) signal.call(this, data);
};

/**
 * The WebRTC data connection between host and phone: `@thaunknown/simple-peer`, the maintained
 * fork `bittorrent-tracker` uses too, in the same build (`lite.js`), so one copy is bundled.
 */
export { Peer as RtcPeer };
