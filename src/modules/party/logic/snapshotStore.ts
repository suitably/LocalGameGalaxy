/**
 * A value with subscribers, in the shape `useSyncExternalStore` wants
 * [ID: LOGIC-PARTY-SNAPSHOT-STORE]. Base class of the party's link objects, which live outside
 * React (`partyQrLinks.ts`, `partyDirectLinks.ts`).
 */
export type StoreListener = () => void;

export class SnapshotStore<T> {
  private readonly listeners = new Set<StoreListener>();
  private value: T;
  constructor(initial: T) {
    this.value = initial;
  }
  getSnapshot = (): T => this.value;
  subscribe = (listener: StoreListener): (() => void) => {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  };
  protected set(next: T): void {
    this.value = next;
    for (const listener of [...this.listeners]) listener();
  }
}
