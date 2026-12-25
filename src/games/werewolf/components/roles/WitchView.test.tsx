// @vitest-environment happy-dom
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, expect, it, vi } from 'vitest';
import type { NightAction, Player } from '../../logic/types';
import { WitchView } from './WitchView';

Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });

vi.mock('react-i18next', async (original) => ({
  ...(await original<typeof import('react-i18next')>()),
  useTranslation: () => ({ t: (key: string) => key.split('.').pop()! }),
}));

const player = (id: string, isDeadSoon = false): Player => ({
  id,
  name: id,
  role: 'VILLAGER',
  isAlive: true,
  needsToAct: false,
  powerState: { isDeadSoon },
});

let root: Root;
let host: HTMLElement;
const onAction = vi.fn<(action: NightAction) => void>();
function show(players: Player[]) {
  onAction.mockClear();
  host = document.createElement('div');
  root = createRoot(host);
  act(() =>
    root.render(
      <WitchView
        players={players}
        powerState={{ hasHealPotion: true, hasKillPotion: true }}
        onAction={onAction}
        onSkip={() => {}}
      />,
    ),
  );
}
const labels = () => [...host.querySelectorAll('button')].map((b) => b.textContent);
const tap = (label: string) =>
  act(() => [...host.querySelectorAll('button')].find((b) => b.textContent === label)!.click());

afterEach(() => act(() => root.unmount()));

it('lets the witch pick whom to save when two players are dying (#1635)', () => {
  show([player('Vera', true), player('Vito'), player('Wolf', true)]);
  tap('use_heal');
  expect(labels()).toEqual(['Vera', 'Wolf', 'back']);
  tap('Wolf');
  expect(onAction).toHaveBeenCalledExactlyOnceWith({ type: 'HEAL', targetId: 'Wolf' });
});

it('asks for the only victim by name', () => {
  show([player('Vera'), player('Vito', true)]);
  tap('use_heal');
  tap('yes');
  expect(onAction).toHaveBeenCalledExactlyOnceWith({ type: 'HEAL', targetId: 'Vito' });
});
