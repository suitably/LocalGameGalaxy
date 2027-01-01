/** Who is told when the stage changes, from rare to frequent: `emit`, `notifyLive`, `pictureChanged`. */
export class StageSignals {
  private listeners = new Set<() => void>();
  private version = 0;
  private liveListeners = new Set<() => void>();
  private liveVersion = 0;
  private pictureListeners = new Set<() => void>();

  subscribe = (fn: () => void) => {
    this.listeners.add(fn);
    return () => this.listeners.delete(fn);
  };
  getVersion = () => this.version;

  /**
   * Progress while playing (position, section results, what learn mode waits for).
   * Only the small views that show it subscribe, so the page itself re-renders on
   * real changes (start, pause, song, players) and not several times per second.
   */
  subscribeLive = (fn: () => void) => {
    this.liveListeners.add(fn);
    return () => this.liveListeners.delete(fn);
  };
  getLiveVersion = () => this.liveVersion;
  notifyLive() {
    this.liveVersion++;
    this.liveListeners.forEach((fn) => fn());
    this.pictureChanged();
  }

  /**
   * Anything the canvas shows changed, played keys and the sung pitch included. Unless the song
   * plays, the canvas draws only then (#2596), so a change without `emit` or `notifyLive` must
   * call `pictureChanged`.
   */
  subscribePicture = (fn: () => void) => {
    this.pictureListeners.add(fn);
    return () => this.pictureListeners.delete(fn);
  };
  pictureChanged() {
    this.pictureListeners.forEach((fn) => fn());
  }

  emit() {
    this.version++;
    this.listeners.forEach((fn) => fn());
    this.notifyLive();
  }
}
