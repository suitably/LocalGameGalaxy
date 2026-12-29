// @vitest-environment happy-dom
/** #2212: the roll button keeps the focus, so a keyboard player rolls three times in a row. */
import { act, useState } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { KniffelDiceRoller } from './KniffelDiceRoller';

vi.mock('react-i18next', () => ({ useTranslation: () => ({ t: (key: string) => key }) }));
Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });

let root: Root;
const onRoll = vi.fn();
function Panel() {
  const [rollCount, setRollCount] = useState(0);
  return (
    <KniffelDiceRoller
      dice={[1, 2, 3, 4, 5]}
      heldDice={[false, false, false, false, false]}
      rollCount={rollCount}
      onRoll={() => {
        onRoll();
        setRollCount((n) => n + 1);
      }}
      onToggleHold={() => {}}
    />
  );
}
const button = () =>
  document.querySelector<HTMLButtonElement>('[data-room-target="kniffel.roll"]')!;
const press = () => act(() => button().click());

beforeEach(() => {
  vi.useFakeTimers();
  onRoll.mockClear();
  root = createRoot(document.body.appendChild(document.createElement('div')));
  act(() => root.render(<Panel />));
});
afterEach(() => {
  act(() => root.unmount());
  document.body.innerHTML = '';
  vi.useRealTimers();
});

it('is never disabled for the browser and ignores presses while the dice roll', () => {
  button().focus();
  for (let roll = 1; roll <= 3; roll++) {
    press();
    press();
    expect(button().disabled).toBe(false);
    expect(button().getAttribute('aria-disabled')).toBe('true');
    act(() => vi.advanceTimersByTime(400));
    expect(onRoll).toHaveBeenCalledTimes(roll);
    expect(document.activeElement).toBe(button());
  }
  press();
  act(() => vi.advanceTimersByTime(400));
  expect(onRoll).toHaveBeenCalledTimes(3);
});
