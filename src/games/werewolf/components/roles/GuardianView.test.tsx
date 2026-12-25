import { renderToStaticMarkup } from 'react-dom/server';
import { expect, it, vi } from 'vitest';
import type { Player } from '../../logic/types';
import { GuardianView } from './GuardianView';

vi.mock('react-i18next', async (original) => ({
  ...(await original<typeof import('react-i18next')>()),
  useTranslation: () => ({
    t: (key: string, o?: { name?: string }) => (o?.name ? `${key} ${o.name}` : key),
  }),
}));

const players = ['Vera', 'Vito'].map((id): Player => ({
  id,
  name: id,
  role: 'VILLAGER',
  isAlive: true,
  needsToAct: false,
  powerState: {},
}));
const buttons = (round: number) => {
  const html = renderToStaticMarkup(
    <GuardianView
      players={players}
      round={round}
      powerState={{ lastProtected: { id: 'Vera', round: 1 } }}
      onAction={() => {}}
      onSkip={() => {}}
    />,
  );
  return {
    names: [...html.matchAll(/<button[^>]*>(\w+)</g)].map((m) => m[1]),
    hint: html.includes('guardian.not_again Vera'),
  };
};

it('does not offer the player protected last night, and says why (#1641)', () => {
  expect(buttons(2)).toEqual({ names: ['Vito'], hint: true });
});

it('offers everyone again after a night in between', () => {
  expect(buttons(3)).toEqual({ names: ['Vera', 'Vito'], hint: false });
});
