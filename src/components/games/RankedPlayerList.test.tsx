import { describe, expect, it } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import { RankedPlayerList } from './RankedPlayerList';
import { GameOverBanner } from './GameOverBanner';

const text = (html: string) =>
  html
    .replace(/<style[^>]*>.*?<\/style>/g, '')
    .replace(/<!-- -->/g, '')
    .replace(/<[^>]+>/g, '|');

describe('RankedPlayerList', () => {
  it('numbers the players in the given order and shows score and detail', () => {
    const html = text(
      renderToStaticMarkup(
        <RankedPlayerList
          players={[
            { id: 'a', name: 'Alex', score: '12P', detail: <span>rows 3</span> },
            { id: 'b', name: 'Bente', score: '7P' },
          ]}
        />,
      ),
    );
    expect(html).toMatch(/1\. Alex.*rows 3.*12P.*2\. Bente.*7P/);
  });
});

describe('GameOverBanner', () => {
  it('shows the trophy only when asked for', () => {
    const plain = renderToStaticMarkup(<GameOverBanner title="Over">body</GameOverBanner>);
    expect(text(plain)).toMatch(/Over.*body/);
    expect(plain).not.toContain('EmojiEventsRoundedIcon');
    const withTrophy = renderToStaticMarkup(
      <GameOverBanner title="Over" trophy={{ size: 56, color: 'warning.main' }} />,
    );
    expect(withTrophy).toContain('EmojiEventsRoundedIcon');
  });
});
