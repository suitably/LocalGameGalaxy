/**
 * Actions of a sealed game in boxes [ID: MODULE-ROOM-ACTION-BOXES] (#1228)
 *
 * The host takes an action only from the known device of the player it claims to be from, only for
 * the running host run, and only once: a recorded box does nothing.
 */
import { localId } from '../../../lib/secureRandom';
import type { DeviceSeals } from './deviceSeals';
import type { SealedBox } from './sealCrypto';
import type { SealedAction } from './sealedMessages';

export class ActionBoxes<A> {
  private readonly devices: DeviceSeals;
  /** The run can raise its epoch (`rivalRun`), so what counts is where it began. */
  private runStart = 0;
  private readonly taken = new Set<string>();

  constructor(devices: DeviceSeals) {
    this.devices = devices;
  }

  /** Host: the run `epoch` begins; boxes meant for an older one do not count. */
  startRun(epoch: number): number {
    this.runStart = epoch;
    this.taken.clear();
    return epoch;
  }

  /** Guest: `action` for the run `epoch` of player `host`; `undefined` without the host's key. */
  seal(host: string, action: A, epoch: number): Promise<SealedBox | undefined> {
    const body: SealedAction<A> = { action, epoch, id: localId(undefined, 16) };
    return this.devices.seal('action', host, body);
  }

  /** Host: the action player `from` sent, or `undefined` if it is not proven or a repeat. */
  async open(from: string, box: SealedBox | undefined): Promise<A | undefined> {
    const sent = await this.devices.open<SealedAction<A>>('action', from, box);
    if (!sent || !(sent.epoch >= this.runStart) || this.taken.has(sent.id)) return undefined;
    this.taken.add(sent.id);
    return sent.action;
  }
}
