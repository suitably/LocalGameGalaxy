// @vitest-environment happy-dom
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { RouteActiveContext } from '../../../../context/routeActiveContext';
import { useSessionKeyboardShortcuts } from './useSessionKeyboardShortcuts';

Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });

const SHORTCUT_KEYS = [
  ...['Escape', 'Backspace', ' ', 'MediaPlayPause'],
  ...['ArrowLeft', 'ArrowRight', 'MediaRewind', 'MediaFastForward'],
];

let cleanUp = () => {};
afterEach(() => cleanUp());

/** The hook at second 60 of a song, next to a page button and an open select list. */
function mountSession({ minimised = false, isFinished = false, routeActive = true } = {}) {
  const audio = { currentTime: 60, duration: 180 } as HTMLAudioElement;
  const audioRef = { current: audio };
  const noRef = { current: null };
  const onExit = vi.fn();
  const togglePlay = vi.fn();
  const seekVideo = vi.fn();
  function Session(props: { minimised: boolean }) {
    useSessionKeyboardShortcuts({
      audioRef,
      vocalsRef: noRef,
      seekVideo,
      isMinimised: props.minimised,
      isFinished,
      isPausedForScore: false,
      togglePlay,
      onExit,
    });
    return null;
  }
  const container = document.body.appendChild(document.createElement('div'));
  const root = createRoot(container);
  const render = (isMinimised: boolean) =>
    act(() =>
      root.render(
        <RouteActiveContext.Provider value={routeActive}>
          <Session minimised={isMinimised} />
          <button>Play</button>
          <ul role="listbox">
            <li tabIndex={-1}>Singer</li>
          </ul>
        </RouteActiveContext.Provider>,
      ),
    );
  render(minimised);
  cleanUp = () => {
    act(() => root.unmount());
    container.remove();
  };

  /** Presses a key on an element; true when it was left to the page. */
  const press = (key: string, selector = 'button') => {
    const element = container.querySelector<HTMLElement>(selector)!;
    element.focus();
    const reachedPage = vi.fn();
    element.addEventListener('keydown', reachedPage, { once: true });
    const event = new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true });
    element.dispatchEvent(event);
    return reachedPage.mock.calls.length === 1 && !event.defaultPrevented;
  };
  return { audio, onExit, togglePlay, press, render };
}

describe('useSessionKeyboardShortcuts', () => {
  it('controls the song while the stage is shown', () => {
    const { audio, onExit, togglePlay, press } = mountSession();
    expect(press('ArrowRight')).toBe(false);
    expect(audio.currentTime).toBe(70);
    press('ArrowLeft');
    expect(audio.currentTime).toBe(60);
    press(' ');
    expect(togglePlay).toHaveBeenCalledTimes(1);
    expect(onExit).not.toHaveBeenCalled();
    press('Escape');
    expect(onExit).toHaveBeenCalledTimes(1);
  });

  it.each(SHORTCUT_KEYS)('leaves "%s" to the library while minimised (#1464)', (key) => {
    const { audio, onExit, togglePlay, press } = mountSession({ minimised: true });
    expect(press(key)).toBe(true);
    expect(document.activeElement?.tagName).toBe('BUTTON');
    expect(audio.currentTime).toBe(60);
    expect(togglePlay).not.toHaveBeenCalled();
    expect(onExit).not.toHaveBeenCalled();
  });

  it('does not leave a waiting score board while minimised (#1464)', () => {
    const { onExit, press } = mountSession({ minimised: true, isFinished: true });
    expect(press(' ')).toBe(true);
    expect(onExit).not.toHaveBeenCalled();
  });

  it('follows the stage when it is minimised and shown again', () => {
    const { onExit, press, render } = mountSession();
    render(true);
    press('Escape');
    expect(onExit).not.toHaveBeenCalled();
    render(false);
    press('Escape');
    expect(onExit).toHaveBeenCalledTimes(1);
  });

  it('leaves Escape to an open select list on the stage (#1464)', () => {
    const { onExit, press } = mountSession();
    expect(press('Escape', 'li')).toBe(true);
    expect(onExit).not.toHaveBeenCalled();
  });

  it('is off while another page is open (#888)', () => {
    const { onExit, press } = mountSession({ routeActive: false });
    expect(press('Escape')).toBe(true);
    expect(onExit).not.toHaveBeenCalled();
  });
});
