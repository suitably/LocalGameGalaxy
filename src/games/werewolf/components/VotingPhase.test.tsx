/** The Black Cat's curse is an extra vote in exactly one vote (#1642). */
import { renderToStaticMarkup } from 'react-dom/server';
import { expect, it, vi } from 'vitest';
import { gameReducer } from '../logic/gameReducer';
import { INITIAL_STATE, type GameState, type Player } from '../logic/types';
import { VotingPhase } from './VotingPhase';

vi.mock('react-i18next', async (original) => ({
  ...(await original<typeof import('react-i18next')>()),
  useTranslation: () => ({
    t: (key: string, o?: { name?: string }) => (o?.name ? `${key} ${o.name}` : key),
  }),
}));

const player = (id: string, role: string): Player => ({
  id,
  name: id,
  role,
  isAlive: true,
  needsToAct: false,
  powerState: {},
});

const night: GameState = {
  ...INITIAL_STATE,
  phase: 'NIGHT',
  round: 1,
  players: [
    player('Wolf', 'WEREWOLF'),
    player('Cat', 'BLACK_CAT'),
    player('Vera', 'VILLAGER'),
    player('Vito', 'VILLAGER'),
  ],
};
const html = (state: GameState) =>
  renderToStaticMarkup(
    <VotingPhase players={state.players} round={1} onVote={() => {}} onSkipVote={() => {}} />,
  );
const next = (state: GameState) => gameReducer(state, { type: 'NEXT_PHASE' });

it('names the cursed player at the vote and lifts the curse at the next night', () => {
  const cursed = gameReducer(night, {
    type: 'NIGHT_ACTION',
    role: 'BLACK_CAT',
    action: { type: 'CURSE', targetId: 'Vera' },
  });
  const vote = next(next(cursed));
  expect(vote.phase).toBe('VOTING');
  expect(html(vote)).toContain('games.werewolf.voting.cursed Vera');

  for (const after of [next(vote), gameReducer(vote, { type: 'KILL_PLAYER', id: 'Vito' })])
    expect(after.players.some((p) => p.powerState.isCursed)).toBe(false);
  expect(html(next(next(next(vote))))).not.toContain('voting.cursed');
});

it('says nothing about a cursed player who died in the night', () => {
  const dead = { ...player('Vera', 'VILLAGER'), isAlive: false, powerState: { isCursed: true } };
  expect(html({ ...night, players: [...night.players.slice(0, 2), dead] })).not.toContain('cursed');
});
