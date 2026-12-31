// @vitest-environment happy-dom
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { FinalRanking } from './FinalRanking';

vi.mock('react-i18next', () => ({
  useTranslation: () => ({
    t: (key: string, o?: { count: number }) => (o ? `${key}:${o.count}` : key),
  }),
}));

const player = (name: string, score: number) => ({ id: name, name, score });

describe('FinalRanking', () => {
  let root: Root;
  beforeEach(() => {
    vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
    root = createRoot(document.body.appendChild(document.createElement('div')));
  });
  afterEach(() => {
    act(() => root.unmount());
    document.body.innerHTML = '';
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });
  const show = (...players: ReturnType<typeof player>[]) =>
    act(() => root.render(<FinalRanking title="Over" players={players} />));
  const text = () => document.body.textContent;

  it('lists three players by score, the winner first', () => {
    show(player('Anna', 123), player('Ben', 129), player('Cleo', 116));
    expect(text()).toBe('Over1. Ben1292. Anna1233. Cleo116');
  });

  it('shares a place between equal scores', () => {
    show(player('Anna', 116), player('Ben', 129), player('Cleo', 129));
    expect(text()).toBe('Over1. Ben1291. Cleo1293. Anna116');
  });

  it('shows only the total of a single player', () => {
    show(player('Anna', 123));
    expect(text()).toBe('Overcommon.points:123');
  });

  it('comes into view once, when the game ends', () => {
    const scroll = vi.spyOn(Element.prototype, 'scrollIntoView').mockImplementation(() => {});
    show(player('Anna', 1), player('Ben', 2));
    show(player('Anna', 3), player('Ben', 2));
    expect(scroll).toHaveBeenCalledTimes(1);
  });
});
