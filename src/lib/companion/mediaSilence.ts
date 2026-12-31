import { SILENCE_LIMIT_MS } from './companionRequest';

/** `HTMLMediaElement.HAVE_FUTURE_DATA`: enough to play on. */
const HAVE_FUTURE_DATA = 3;
/** Data arrived, or the element starts over with a new request. */
const HEARD = ['progress', 'canplay', 'playing', 'loadstart'];
/** The element may have begun or stopped to wait. */
const CHANGED = ['play', 'waiting', 'seeking', 'pause', 'ended', 'error', 'emptied'];

/**
 * The limit of `fetchInTime` for what an `<audio>` or `<video>` element loads by itself: a server
 * that goes silent causes no `error` event, the element waits as long as the connection is open
 * (#2307). Calls `onSilent` when the element wants to play, has nothing to play and got nothing for
 * `SILENCE_LIMIT_MS`. A paused one does not count: browsers stop loading once enough is there.
 * Returns the end of the watch.
 */
export function watchMediaSilence(el: HTMLMediaElement, onSilent: () => void): () => void {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const stop = () => {
    clearTimeout(timer);
    timer = undefined;
  };
  const changed = () => {
    const waits = !el.paused && !el.ended && !el.error && el.readyState < HAVE_FUTURE_DATA;
    if (!waits) stop();
    // a seek while it waits does not start the count over: nothing came in
    else
      timer ??= setTimeout(() => {
        stop();
        onSilent();
      }, SILENCE_LIMIT_MS);
  };
  const heard = () => {
    stop();
    changed();
  };

  HEARD.forEach((type) => el.addEventListener(type, heard));
  CHANGED.forEach((type) => el.addEventListener(type, changed));
  changed();
  return () => {
    stop();
    HEARD.forEach((type) => el.removeEventListener(type, heard));
    CHANGED.forEach((type) => el.removeEventListener(type, changed));
  };
}
