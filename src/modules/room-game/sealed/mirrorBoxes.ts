/**
 * The copy of a sealed game for the device that may go on with it [ID: MODULE-ROOM-MIRROR-BOXES]
 * (ADR-0015)
 *
 * Host: seals the state for the one device it decided on (`RoomRole.mirrorTo`). That device keeps
 * the newest copy the room's known host sealed (`mirrorFrom`), in memory only.
 */
import type { RoomRole } from '../roomPeerRegistry';
import { revisionOrder } from '../roomSync';
import type { DeviceSeals } from './deviceSeals';
import type { Mirror, SealedMessageOf } from './sealedMessages';

type MirrorMessage = SealedMessageOf<'mirror', never, never>;

export class MirrorBoxes<S> {
  /** The newest copy sent to this device. */
  held: Mirror<S> | null = null;
  private readonly devices: DeviceSeals;
  private readonly myId: string;
  /** What was sent last (run, rev and receiver), so repeats are skipped. */
  private sent = '';

  constructor(devices: DeviceSeals, myId: string) {
    this.devices = devices;
    this.myId = myId;
  }

  /**
   * Whether the game can go on from the held copy: it is at most one step behind what is `shown`
   * (the host may be lost between two messages). An older one would take back moves.
   */
  fits(shown: { rev: number; epoch?: number } | null): boolean {
    if (!this.held || !shown) return this.held !== null;
    return revisionOrder({ ...shown, rev: shown.rev - 1 }, this.held) >= 0;
  }

  /** The next copy goes out even if it is the same. */
  sendAgain(): void {
    this.sent = '';
  }

  /** The message for the device `role` names now, or `null` if there is nothing to send. */
  async seal(role: () => RoomRole | null, mirror: Mirror<S>): Promise<MirrorMessage | null> {
    const to = role()?.mirrorTo;
    if (!to || to.id === this.myId) return null;
    const what = `${mirror.epoch}|${mirror.rev}|${to.id}|${to.key}`;
    if (this.sent === what) return null;
    const box = await this.devices.seal('mirror', to.id, mirror, to.key);
    // The choice can change while sealing.
    if (!box || role()?.mirrorTo?.key !== to.key) return null;
    this.sent = what;
    return { kind: 'mirror', from: this.myId, to: to.id, box };
  }

  /** Keeps the copy in `msg` if the known host sealed it, it is not old and `wanted` still holds. */
  async receive(role: RoomRole | null, msg: MirrorMessage, wanted: () => boolean): Promise<void> {
    const from = role?.mirrorFrom;
    if (!from || msg.from !== from.id || !wanted()) return;
    const mirror = await this.devices.open<Mirror<S>>('mirror', from.id, msg.box, from.key);
    if (!mirror || (this.held && revisionOrder(this.held, mirror) < 0) || !wanted()) return;
    this.held = mirror;
  }
}
