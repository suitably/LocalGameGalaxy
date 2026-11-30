import { describe, it, expect, vi } from 'vitest';
import { renderToString } from 'react-dom/server';
import { GarticDrawingStep } from './GarticDrawingStep';

vi.mock('react-i18next', () => ({
  useTranslation: () => ({ t: (key: string) => key }),
}));
vi.mock('../../../modules/drawing', () => ({
  DrawingCanvas: () => <div data-testid="canvas" />,
}));

const render = (promptText: string) =>
  renderToString(
    <GarticDrawingStep promptText={promptText} authorName="Mia" onSubmitDrawing={() => {}} />,
  );

/** CSS rules Emotion emitted for the banner inside the media query starting at `minWidth`. */
const bannerCss = (html: string, minWidth: number): string => {
  const cls = /class="([^"]*)"[^>]*data-testid="gartic-draw-banner"/.exec(html)?.[1] ?? '';
  const emotionClass = cls.split(' ').find((c) => c.startsWith('css-')) ?? '';
  expect(emotionClass).not.toBe('');
  const start = html.indexOf(`@media (min-width:${minWidth}px){.${emotionClass}{`);
  expect(start).toBeGreaterThanOrEqual(0);
  return html.slice(start, html.indexOf('}}', start));
};

describe('GarticDrawingStep', () => {
  it('shows the prompt, its author and the canvas', () => {
    const html = render('A cat on a unicycle');
    expect(html).toContain('A cat on a unicycle');
    expect(html).toContain('Mia');
    expect(html).toContain('guessart.drawWordPrompt');
    expect(html).toContain('data-testid="canvas"');
  });

  it('stacks the banner on a phone so the prompt keeps the full width (#878)', () => {
    const html = render('x'.repeat(70));
    expect(bannerCss(html, 0)).toContain('flex-direction:column');
    expect(bannerCss(html, 600)).toContain('flex-direction:row');
    expect(html).not.toContain('flex-wrap:wrap');
  });
});
