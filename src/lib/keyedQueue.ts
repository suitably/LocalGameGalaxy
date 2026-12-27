/** Runs the tasks of one key one after the other, in the order given; different keys side by side. */
export class KeyedQueue {
  private readonly last = new Map<string, Promise<void>>();

  /** Resolves or rejects like `task`; an error does not stop the tasks after it. */
  run<T>(key: string, task: () => Promise<T>): Promise<T> {
    const result = (this.last.get(key) ?? Promise.resolve()).then(task);
    const done: Promise<void> = result.then(
      () => this.forget(key, done),
      () => this.forget(key, done),
    );
    this.last.set(key, done);
    return result;
  }

  /** What is added next does not wait for what was added so far. */
  clear(): void {
    this.last.clear();
  }

  private forget(key: string, done: Promise<void>): void {
    if (this.last.get(key) === done) this.last.delete(key);
  }
}
