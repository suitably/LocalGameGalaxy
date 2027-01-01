/**
 * Which key each open channel was opened with [ID: MODULES-SYNC-CHANNEL-KEYS] (#2520)
 *
 * What the brokers keep arrives when a channel is opened and is dropped without the right key. A
 * running app that gets the key from a new link has to open the channel again.
 */
import { onRoomKeyChange } from './roomKeys';

export class ChannelKeys {
  private readonly openedWith = new Map<string, string | null>();
  private stop: (() => void) | null = null;
  private readonly keyFor: (channelId: string) => string | null;
  private readonly reopen: (channelId: string) => void;

  constructor(
    keyFor: (channelId: string) => string | null,
    /** Must call `opened` again. */
    reopen: (channelId: string) => void,
  ) {
    this.keyFor = keyFor;
    this.reopen = reopen;
  }

  opened(channelId: string): void {
    this.stop ??= onRoomKeyChange(() => {
      for (const [id, key] of [...this.openedWith]) if (key !== this.keyFor(id)) this.reopen(id);
    });
    this.openedWith.set(channelId, this.keyFor(channelId));
  }

  left(channelId: string): void {
    this.openedWith.delete(channelId);
  }

  clear(): void {
    this.stop?.();
    this.stop = null;
    this.openedWith.clear();
  }
}
