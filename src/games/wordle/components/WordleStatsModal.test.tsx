// @vitest-environment happy-dom
import { expect, it, vi } from 'vitest';
import { dialogButtons } from '../../../lib/testing/dialogButtons';
import { mountForTests } from '../../../lib/testing/mountForTests';
import type { WordleStats } from '../logic/types';
import { WordleStatsModal } from './WordleStatsModal';

vi.mock('react-i18next', () => ({
  useTranslation: () => ({ t: (key: string) => key }),
}));

const mount = mountForTests();
const stats = { played: 1, wins: 1, guessDistribution: {} } as WordleStats;

it.each([
  [
    'practice',
    'won',
    ['common.close: text', 'common.share: outlined', 'wordle.play_again: contained'],
  ],
  ['practice', 'playing', ['common.close: text', 'wordle.play_again: outlined']],
  ['daily', 'lost', ['common.close: text', 'common.share: contained']],
  ['daily', 'playing', ['common.close: text']],
] as const)('%s, %s: one main button at the end of a game (#2376)', async (mode, status, want) => {
  await mount(
    <WordleStatsModal
      open
      onClose={() => {}}
      stats={stats}
      gameStatus={status}
      targetWord="HOUSE"
      evaluations={[]}
      mode={mode}
      dateKey="2026-12-30"
      onPlayAgain={() => {}}
    />,
  );
  expect(dialogButtons()).toEqual(want);
});
