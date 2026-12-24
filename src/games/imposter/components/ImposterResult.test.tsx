import { createTheme, ThemeProvider } from '@mui/material/styles';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';
import { piecePalette } from '../../../lib/themeTokens';
import { ImposterResult } from './ImposterResult';

vi.mock('react-i18next', () => {
  const t = (key: string, o?: object) => `${key} ${o ? Object.values(o).join(' ') : ''}`.trim();
  return { useTranslation: () => ({ t, i18n: { language: 'en' } }) };
});

const show = (kicked: string | null) =>
  renderToStaticMarkup(
    <ThemeProvider theme={createTheme({ palette: { piece: piecePalette } })}>
      <ImposterResult
        players={['Ann', 'Ben', 'Cleo'].map((name) => ({ id: name, name }))}
        result={{
          imposterIds: ['Ann'],
          word: 'Pizza',
          hint: 'Burger',
          kicked,
          winner: 'IMPOSTERS',
          tally: { Ben: 2, Cleo: 1 },
        }}
      />
    </ThemeProvider>,
  );

describe('Imposter result in a party room', () => {
  it('names the imposter, the word and every vote', () => {
    const html = show('Ben');
    expect(html).toContain('revealed_role Ben games.imposter.result.normal');
    expect(html).toContain('imposter_was 1 Ann');
    expect(html).toContain('word_was Pizza Burger');
    expect(html).toContain('Ann · games.imposter.room.votes 0');
    expect(html).toContain('Ben · games.imposter.room.votes 2');
  });

  it('names the imposter after a tie, too', () => {
    const html = show(null);
    expect(html).toContain('games.imposter.room.tie');
    expect(html).toContain('imposter_was 1 Ann');
  });
});
