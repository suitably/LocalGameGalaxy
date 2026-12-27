/**
 * Whether any broker is connected, and when an outage ends [ID: MODULES-SYNC-OUTAGE] (#1330)
 */
export class OutageWatch {
  /** Since when no broker is connected (ms); `null`: connected, or not trying yet. */
  downSince: number | null = null;
  /** A broker was connected before, so the next first one ends an outage. */
  private wasConnected = false;
  private readonly listeners = new Set<() => void>();

  /** While down, `downSince` stays at the first failure: retries do not restart the clock. */
  down(): void {
    this.downSince ??= Date.now();
  }

  /** A broker is connected. Returns whether that ends an outage; the first connection does not. */
  up(): boolean {
    const outage = this.downSince !== null && this.wasConnected;
    this.wasConnected = true;
    this.downSince = null;
    return outage;
  }

  onBack(listener: () => void): () => void {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  }

  tellBack(): void {
    for (const listener of [...this.listeners]) listener();
  }

  /** Forgets everything, the listeners too. */
  clear(): void {
    this.downSince = null;
    this.wasConnected = false;
    this.listeners.clear();
  }
}
