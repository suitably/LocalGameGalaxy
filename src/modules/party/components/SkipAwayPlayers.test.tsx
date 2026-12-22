// @vitest-environment happy-dom
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { universalPartyManager } from '../logic/universalPartyManager';
import { LISTEN_FIRST_MS, SkipAwayPlayers } from './SkipAwayPlayers';

const health = vi.hoisted(() => ({ after: 0, offline: false }));
vi.mock('../hooks/usePartyRoomHealth', () => ({
  usePartyRoomHealth: () => ({ now: Date.now() + health.after, offline: health.offline }),
}));
vi.mock('react-i18next', () => ({
  useTranslation: () => ({
    t: (key: string, o?: { name?: string }) => `${key}${o?.name ? ` ${o.name}` : ''}`,
  }),
}));

const players = [
  { id: 'a', name: 'Anna' },
  { id: 'b', name: 'Ben' },
];

describe('SkipAwayPlayers', () => {
  let root: Root;
  const onSkip = vi.fn();

  beforeEach(() => {
    vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
    const host = document.body.appendChild(document.createElement('div'));
    root = createRoot(host);
    health.after = LISTEN_FIRST_MS + 1000;
    health.offline = false;
    vi.spyOn(universalPartyManager, 'isPresent').mockImplementation((id) => id === 'b');
  });
  afterEach(() => {
    act(() => root.unmount());
    document.body.innerHTML = '';
    onSkip.mockReset();
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  const render = (step = '1') =>
    act(() =>
      root.render(
        <SkipAwayPlayers
          roomId="ROOM"
          players={players}
          step={step}
          effect="storyteller"
          onSkip={onSkip}
        />,
      ),
    );
  const button = (text: string) =>
    [...document.querySelectorAll('button')].find((b) => b.textContent === text);
  const press = (text: string) => act(() => button(text)!.click());

  it('offers to skip only the players who are away', () => {
    render();
    expect(button('party.away.skip Anna')).toBeDefined();
    expect(button('party.away.skip Ben')).toBeUndefined();
  });

  it('leaves out a player whose helper is there', () => {
    act(() =>
      root.render(
        <SkipAwayPlayers
          roomId="ROOM"
          players={[
            { id: 'a', name: 'Anna', helperId: 'b' },
            { id: 'c', name: 'Cleo', helperId: 'd' },
          ]}
          step="1"
          effect="cards"
          onSkip={onSkip}
        />,
      ),
    );
    expect(button('party.away.skip Anna')).toBeUndefined();
    expect(button('party.away.skip Cleo')).toBeDefined();
  });

  it('says what the skip costs and waits for the answer', () => {
    render();
    press('party.away.skip Anna');
    expect(document.body.textContent).toContain('party.away.effect.storyteller Anna');
    expect(onSkip).not.toHaveBeenCalled();
    press('party.away.confirm');
    expect(onSkip).toHaveBeenCalledWith('a');
  });

  it('offers the same away player again on a later turn with the same step key', () => {
    render('0');
    press('party.away.skip Anna');
    press('party.away.confirm');
    expect(button('party.away.skip Anna')).toBeUndefined();
    render('1');
    render('0');
    expect(button('party.away.skip Anna')).toBeDefined();
  });

  it('offers nobody while this device is offline, nor right after it is back', () => {
    health.offline = true;
    render();
    expect(document.body.textContent).toBe('');
    health.offline = false;
    render();
    expect(document.body.textContent).toBe('');
    health.after += LISTEN_FIRST_MS;
    render();
    expect(button('party.away.skip Anna')).toBeDefined();
  });

  it('does not ask again by itself when the player returns and drops once more', () => {
    const present = vi.spyOn(universalPartyManager, 'isPresent');
    present.mockReturnValue(false);
    render();
    press('party.away.skip Anna');
    present.mockReturnValue(true);
    render();
    present.mockReturnValue(false);
    render();
    expect(document.body.textContent).not.toContain('party.away.effect');
    expect(button('party.away.skip Anna')).toBeDefined();
  });

  it('listens a while before calling anyone away', () => {
    health.after = 1000;
    render();
    expect(document.body.textContent).toBe('');
  });

  it('listens again after the phone woke up or the room was out of hearing', () => {
    vi.useFakeTimers();
    render();
    // Locked for a minute: the next check finds the page only just visible again.
    vi.advanceTimersByTime(60_000);
    health.after = 0;
    act(() => void document.dispatchEvent(new Event('visibilitychange')));
    render();
    expect(button('party.away.skip Anna')).toBeUndefined();
    health.after = LISTEN_FIRST_MS + 1000;
    render();
    expect(button('party.away.skip Anna')).toBeDefined();
    vi.spyOn(universalPartyManager, 'hearingRoomSince').mockReturnValue(Date.now() + 5000);
    render();
    expect(button('party.away.skip Anna')).toBeUndefined();
    vi.useRealTimers();
  });
});
