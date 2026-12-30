/** A link to a section scrolls once every lazy card has its content (#2365). */
// @vitest-environment happy-dom
import { act, lazy } from 'react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import type { GameDefinition } from '../../../lib/gameRegistry';
import { mountForTests } from '../../../lib/testing/mountForTests';
import { GameSettingsDetail } from './GameSettingsDetail';

const show = mountForTests();
const scrolledTo: string[] = [];

/** A section whose content arrives when `load` is called. */
function slowSection(id: string, audience: 'host' | 'client' = 'host') {
  let load = () => {};
  const component = lazy(
    () =>
      new Promise<{ default: React.ComponentType }>((resolve) => {
        load = () => resolve({ default: () => <p>{id} content</p> });
      }),
  );
  return { section: { id, titleKey: id, icon: null, component, audience }, load: () => load() };
}

/** Twice: React shows a loaded card when the first `act` ends, the scroll timer starts after that. */
const settle = async () => {
  await act(() => vi.advanceTimersByTimeAsync(1000));
  await act(() => vi.advanceTimersByTimeAsync(1000));
};

beforeEach(() => {
  vi.useFakeTimers();
  scrolledTo.length = 0;
  vi.spyOn(Element.prototype, 'scrollIntoView').mockImplementation(function (this: Element) {
    scrolledTo.push(this.id);
  });
});
afterEach(() => {
  vi.restoreAllMocks();
  vi.useRealTimers();
});

it('waits for the cards above the target, not for those of other audiences', async () => {
  const first = slowSection('first');
  const target = slowSection('target');
  const phoneOnly = slowSection('phone', 'client');
  const sections = [first.section, target.section, phoneOnly.section];
  const game = { id: 'demo', settings: { sections } } as unknown as GameDefinition;
  await show(<GameSettingsDetail game={game} focusId="target" />);

  target.load();
  await settle();
  expect(document.body.textContent).toContain('target content');
  expect(scrolledTo).toEqual([]);

  first.load();
  await settle();
  expect(scrolledTo).toEqual(['settings-section-target']);
  expect(document.activeElement?.id).toBe('settings-section-target');
});
