/**
 * What this app last asked an element to do. The browser also pauses and plays elements by itself
 * (media keys, another player taking over, a headset that is gone) and fires the same events; only
 * what we asked for tells the two apart (#2505).
 */
const asked = new WeakMap<HTMLMediaElement, 'play' | 'pause'>();

/** A song stopped this soon after its start was hardly stopped by a person. */
export const START_WINDOW_MS = 3000;

/** Every pause of the song's audio by the app goes through here. */
export function pauseMedia(el: HTMLMediaElement | null | undefined): void {
  if (!el) return;
  asked.set(el, 'pause');
  el.pause();
}

/** Every start of the song's audio by the host's session goes through here. */
export function playMedia(el: HTMLMediaElement): Promise<void> {
  asked.set(el, 'play');
  return el.play();
}

/** The app takes over what the browser did: the song is now meant to play or to be paused. */
export function acceptPlayback(el: HTMLMediaElement, state: 'play' | 'pause'): void {
  asked.set(el, state);
}

/** On a `pause` event: the song should play, and did not end or fail. */
export function isPausedByBrowser(el: HTMLMediaElement): boolean {
  return el.paused && !el.ended && !el.error && asked.get(el) === 'play';
}

/** On a `play` event: the song should be paused. */
export function isPlayedByBrowser(el: HTMLMediaElement): boolean {
  return !el.paused && asked.get(el) === 'pause';
}

/** Whether a song the browser paused plays on by itself: right after its start, and once. */
export function shouldPlayOn(nowMs: number, startedAtMs: number, playedOnAtMs: number): boolean {
  return nowMs - startedAtMs < START_WINDOW_MS && nowMs - playedOnAtMs >= START_WINDOW_MS;
}
