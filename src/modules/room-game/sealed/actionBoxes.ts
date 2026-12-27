/**
 * Actions of a sealed game in boxes [ID: MODULE-ROOM-ACTION-BOXES] (#1228)
 *
 * The host takes an action only from the known device of the player it claims to be from, only for
 * the running host run, and only once: a recorded box does nothing.
 */
import { localId } from '../../../lib/secureRandom';
import type { DeviceSeals } from './deviceSeals';
import { HandledMoves, type HandledIds } from './earlyMoves';
import type { SealedAction, SealedMessageOf } from './sealedMessages';

type ActionMessage<A> = SealedMessageOf<'action', A, never>;

export class ActionBoxes<A> {
  private readonly devices: DeviceSeals;
  private readonly sealing: boolean;
  /** The run can raise its epoch (`rivalRun`), so what counts is where it began. */
  private runStart = 0;
  private readonly taken = new Set<string>();
  /** Host: the moves in its game; they outlive a run, a new host passes them on. */
  readonly handled = new HandledMoves();

  /** `handled`: the ids that go with a restored game. */
  constructor(devices: DeviceSeals, sealing: boolean, handled?: HandledIds) {
    this.handled.adopt(handled);
    this.devices = devices;
    this.sealing = sealing;
  }

  /** Host: the run `epoch` begins; boxes meant for an older one do not count. */
  startRun(epoch: number): number {
    this.runStart = epoch;
    this.taken.clear();
    return epoch;
  }

  /**
   * Guest: the message for the run `epoch` of player `host`; `null` if this host would not
   * believe it. `early`: the move's id (`earlyMoves.ts`, `sentMoves.ts`), the same if it is sent
   * again.
   */
  async message(
    host: string,
    epoch: number,
    action: A,
    early?: string,
  ): Promise<ActionMessage<A> | null> {
    const from = this.devices.myId;
    // Only a host that cannot seal believes an action in clear.
    if (!this.sealing || !this.devices.keyOf(host)) return { kind: 'action', from, action, early };
    const body: SealedAction<A> = { action, epoch, id: localId(undefined, 16), early };
    const box = await this.devices.seal('action', host, body);
    return box ? { kind: 'action', from, box } : null;
  }

  /** Host: the action in `msg`, or `undefined` if it is not proven or a repeat. */
  async open(msg: ActionMessage<A>): Promise<A | undefined> {
    const sent = this.sealing ? await this.unbox(msg) : msg;
    return sent && this.handled.note(msg.from, sent.early) ? sent.action : undefined;
  }

  private async unbox({ from, box }: ActionMessage<A>): Promise<SealedAction<A> | undefined> {
    const sent = await this.devices.open<SealedAction<A>>('action', from, box);
    if (!sent || !(sent.epoch >= this.runStart) || this.taken.has(sent.id)) return undefined;
    this.taken.add(sent.id);
    return sent;
  }
}
