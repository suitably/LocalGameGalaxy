/**
 * Host: seals each player's view with the key of that player's device [ID: MODULE-ROOM-SEAT-SEALER]
 */
import type { SealedBox } from './sealCrypto';
import type { SealChannel } from './sealChannel';

export class SeatSealer {
  private readonly channel: SealChannel;
  private readonly keys = new Map<string, string>();
  private readonly registered = new Map<number, string>();

  constructor(channel: SealChannel) {
    this.channel = channel;
  }

  /** The key a device sent with its `hello`. */
  learn(playerId: string, key: JsonWebKey): void {
    this.keys.set(playerId, JSON.stringify(key));
  }

  clear(): void {
    this.keys.clear();
    this.registered.clear();
  }

  async sealFor(seat: number, playerId: string, view: unknown): Promise<SealedBox | undefined> {
    const jwk = this.keys.get(playerId);
    if (!jwk) return undefined;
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
