import type { ReactNode } from 'react';
import { describe, expect, it, vi } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import { KnisterGameOverModal } from './KnisterGameOverModal';

vi.mock('react-i18next', () => ({
  useTranslation: () => ({ t: (key: string) => key }),
}));

// MUI Dialog renders through a portal, which is empty during server rendering.
vi.mock('@mui/material', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@mui/material')>()),
  Dialog: ({ children }: { children: ReactNode }) => <div>{children}</div>,
}));

const grid = Array.from({ length: 5 }, () => Array.from({ length: 5 }, () => 7));
const render = (highScore: number, ownScore: number | null) =>
  renderToStaticMarkup(
    <KnisterGameOverModal
      open
      players={[{ id: 'a', name: 'Ann', grid, isFilled: true }]}
      highScore={highScore}
      ownScore={ownScore}
      onNewGame={() => {}}
      onClose={() => {}}
    />,
  );

describe('KnisterGameOverModal', () => {
  it('takes the score breakdown and the high score from the translations', () => {
    const html = render(3, 3);
    expect(html).toContain('games.knister.score_breakdown');
    expect(html).toContain('games.knister.high_score_value');
    expect(html).not.toMatch(/Zeilen|Spalten|Diagonale|Punkte/);
  });

  it('announces a record for the score of this device, not for the winner (#1687)', () => {
    expect(render(90, 90)).toContain('games.knister.new_high_score');
    expect(render(90, 40)).not.toContain('games.knister.new_high_score');
    expect(render(90, null)).not.toContain('games.knister.new_high_score');
  });
});
