import { describe, expect, it } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import { RankedPlayerList } from './RankedPlayerList';
import { GameOverBanner } from './GameOverBanner';

describe('RankedPlayerList', () => {
  it('numbers the players by place and shows score and detail', () => {
    const html = renderToStaticMarkup(
      <RankedPlayerList
        players={[
          { id: 'a', name: 'Alex', rank: 1, score: '12P', detail: <span>rows 3</span> },
          { id: 'b', name: 'Bente', rank: 1, score: '12P' },
          { id: 'c', name: 'Chris', rank: 3, score: '7P' },
        ]}
      />,
    );
    expect(html).toMatch(/1\. Alex.*rows 3.*12P.*1\. Bente.*12P.*3\. Chris.*7P/);
  });
});

describe('GameOverBanner', () => {
  it('shows the trophy only when asked for', () => {
    const plain = renderToStaticMarkup(<GameOverBanner title="Over">body</GameOverBanner>);
    expect(plain).toMatch(/Over.*body/);
    expect(plain).not.toContain('EmojiEventsRoundedIcon');
    const withTrophy = renderToStaticMarkup(
      <GameOverBanner title="Over" trophy={{ size: 56, color: 'warning.main' }} />,
    );
    expect(withTrophy).toContain('EmojiEventsRoundedIcon');
  });
});
