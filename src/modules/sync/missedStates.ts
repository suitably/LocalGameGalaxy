/**
 * What one broker missed while it was away [ID: MODULES-SYNC-MISSED-STATES]
 *
 * A topic holds one retained message, so only the last one of each topic counts. Who joins late at
 * that broker needs it once the broker is back.
 */

/** Told the topic instead of the broker getting the old message. */
export type MissedListener = (topic: string) => void;

export class MissedStates {
  private readonly sends = new Map<string, () => void>();

  /** A retained message was published; `away`: this broker did not get it. */
  published(topic: string, away: boolean, send: () => void): void {
    if (away) this.sends.set(topic, send);
    else this.sends.delete(topic);
  }

  /** The broker is back. What is in `sentAnyway` reaches it in another way. */
  isBack(sentAnyway: ReadonlySet<string | null>, listener: MissedListener | null): void {
    const missed = [...this.sends].filter(([topic]) => !sentAnyway.has(topic));
    this.sends.clear();
    for (const [topic, send] of missed) {
      if (listener) listener(topic);
      else send();
    }
  }
}
