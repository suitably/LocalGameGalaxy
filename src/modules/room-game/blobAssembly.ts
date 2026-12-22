/**
 * Puts the parts of room content back together [ID: MOD-ROOM-GAME-BLOBS-ASSEMBLY]
 *
 * Parts come from peers, so what is unfinished is bounded in number and size.
 */

/** Bounds what a peer can make this device buffer for one item (40 million characters). */
const MAX_BLOB_PARTS = 200;
/** Bounds the number of items that are still missing parts. */
export const BLOB_MAX_UNFINISHED = 32;
const BLOB_MAX_UNFINISHED_CHARS = 50_000_000;

export class BlobAssembly {
  private readonly items = new Map<string, { parts: string[]; count: number; chars: number }>();

  delete(id: string): void {
    this.items.delete(id);
  }

  /**
   * Takes one part and returns the content once all parts are there. When too much is open, the
   * oldest items are dropped, but never `id` or `asked` (the one this device requested).
   */
  add(
    id: string,
    index: number,
    total: number,
    data: string,
    asked: string | null,
  ): string | undefined {
    if (!Number.isInteger(total) || !Number.isInteger(index)) return;
    if (!(total >= 1 && total <= MAX_BLOB_PARTS && index >= 0 && index < total)) return;
    let entry = this.items.get(id);
    if (!entry || entry.parts.length !== total) {
      if (!entry && this.items.size >= BLOB_MAX_UNFINISHED) {
        const oldest = [...this.items.keys()].find((key) => key !== asked);
        if (oldest !== undefined) this.items.delete(oldest);
      }
      entry = { parts: new Array<string>(total), count: 0, chars: 0 };
      this.items.set(id, entry);
    }
    if (entry.parts[index] === undefined) entry.count++;
    entry.chars += data.length - (entry.parts[index]?.length ?? 0);
    entry.parts[index] = data;
    this.trim(id, asked);
    if (entry.count < total) return;
    this.items.delete(id);
    return entry.parts.join('');
  }

  private trim(current: string, asked: string | null): void {
    let chars = 0;
    for (const entry of this.items.values()) chars += entry.chars;
    for (const [id, entry] of this.items) {
      if (chars <= BLOB_MAX_UNFINISHED_CHARS) return;
      if (id === current || id === asked) continue;
      chars -= entry.chars;
      this.items.delete(id);
    }
  }
}
