/**
 * Host: seals views, each with the key of the device it is for [ID: MODULE-ROOM-SEAT-SEALER]
 */
import type { SealedBox } from './sealCrypto';
import type { SealChannel } from './sealChannel';

export class SeatSealer {
  private readonly channel: SealChannel;
  private readonly keys = new Map<string, string>();
  /** One key slot per device (a seat, or a helper without one). */
  private readonly slots = new Map<string, number>();
  private readonly registered = new Map<number, string>();

  readonly sealing: boolean;

  constructor(channel: SealChannel, sealing: boolean) {
    this.channel = channel;
    this.sealing = sealing;
  }

  /** The key a device sent with its `hello`. */
  learn(playerId: string, key: JsonWebKey): void {
    this.keys.set(playerId, JSON.stringify(key));
  }

  clear(): void {
    this.keys.clear();
    this.slots.clear();
    this.registered.clear();
  }

  async sealFor(playerId: string, view: unknown): Promise<SealedBox | undefined> {
    const jwk = this.keys.get(playerId);
    if (!jwk) return undefined;
    const seat = this.slots.get(playerId) ?? this.slots.size;
    this.slots.set(playerId, seat);
    if (this.registered.get(seat) !== jwk) {
      try {
        await this.channel.registerSeat(seat, JSON.parse(jwk) as JsonWebKey);
      } catch {
        // Not a usable key: that device gets no view, the others still do.
        this.keys.delete(playerId);
        return undefined;
      }
      this.registered.set(seat, jwk);
    }
    return this.channel.sealFor(seat, view);
  }
}
