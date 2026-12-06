import { describe, it, expect, vi } from 'vitest';
import { renderToString } from 'react-dom/server';
import { DrawingCanvas } from './DrawingCanvas';

vi.mock('react-i18next', () => ({
  useTranslation: () => ({ t: (key: string) => key }),
}));
vi.mock('./ExcalidrawLazy', () => ({
  ExcalidrawLazy: () => <div data-testid="excalidraw" />,
}));

const SHORT_LANDSCAPE = '@media (orientation: landscape) and (max-height: 500px)';

/** The CSS Emotion emitted inside the short-landscape media query, in document order. */
const shortLandscapeCss = (html: string): string[] =>
  html
    .split(SHORT_LANDSCAPE)
    .slice(1)
    .map((rest) => rest.slice(0, rest.indexOf('}}')));

describe('DrawingCanvas', () => {
  it('keeps the stacked layout everywhere without a header', () => {
    const html = renderToString(<DrawingCanvas onSubmit={async () => {}} />);
    expect(html).toContain('grid-template-areas:"header" "canvas" "actions"');
    expect(html).toContain('guessart.submitDrawing');
    expect(html).not.toContain(SHORT_LANDSCAPE);
  });

  it('moves the header and the submit button beside the canvas on a short landscape screen (#909)', () => {
    const html = renderToString(
      <DrawingCanvas header={<p data-testid="banner">Draw a cat</p>} onSubmit={async () => {}} />,
    );
    expect(html).toContain('data-testid="banner"');
    expect(html.indexOf('data-testid="banner"')).toBeLessThan(
      html.indexOf('data-testid="excalidraw"'),
    );
    expect(shortLandscapeCss(html)).toContainEqual(
      expect.stringContaining('grid-template-areas:"canvas header" "canvas actions"'),
    );
  });
});
