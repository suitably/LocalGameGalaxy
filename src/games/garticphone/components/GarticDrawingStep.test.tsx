import type { ReactNode } from 'react';
import { describe, it, expect, vi } from 'vitest';
import { renderToString } from 'react-dom/server';
import { GarticDrawingStep } from './GarticDrawingStep';

vi.mock('react-i18next', () => ({
  useTranslation: () => ({ t: (key: string) => key }),
}));
vi.mock('../../../modules/drawing', () => ({
  SHORT_LANDSCAPE_MEDIA: '@media (orientation: landscape) and (max-height: 500px)',
  DraftedDrawingCanvas: ({ header }: { header?: ReactNode }) => (
    <div data-testid="canvas">{header}</div>
  ),
}));

const render = (promptText: string) =>
  renderToString(
    <GarticDrawingStep
      promptText={promptText}
      draft={{ gameId: 'ROOM:1', turn: '1', playerId: 'anna' }}
      onSubmitDrawing={() => {}}
    />,
  );

const LANDSCAPE = '(orientation: landscape) and (max-height: 500px)';

/** Where Emotion emitted the banner's rules for `media`, and those rules. */
const bannerRules = (html: string, media: string): { at: number; css: string } => {
  const cls = /class="([^"]*)"[^>]*data-testid="gartic-draw-banner"/.exec(html)?.[1] ?? '';
  const emotionClass = cls.split(' ').find((c) => c.startsWith('css-')) ?? '';
  expect(emotionClass).not.toBe('');
  const at = html.indexOf(`@media ${media}{.${emotionClass}{`);
  expect(at).toBeGreaterThanOrEqual(0);
  return { at, css: html.slice(at, html.indexOf('}}', at)) };
};

/** The page without the rules inside short-landscape media queries. */
const withoutLandscapeRules = (html: string): string =>
  html
    .split(`@media ${LANDSCAPE}{`)
    .map((part, i) => (i === 0 ? part : part.slice(part.indexOf('}}') + 2)))
    .join('');

describe('GarticDrawingStep', () => {
  it('shows the prompt and the canvas', () => {
    const html = render('A cat on a unicycle');
    expect(html).toContain('A cat on a unicycle');
    expect(html).toContain('guessart.drawWordPrompt');
    expect(html).toContain('data-testid="canvas"');
  });

  it('stacks the banner on a phone so the prompt keeps the full width (#878)', () => {
    const html = render('x'.repeat(70));
    expect(bannerRules(html, '(min-width:0px)').css).toContain('flex-direction:column');
    expect(bannerRules(html, '(min-width:600px)').css).toContain('flex-direction:row');
    expect(withoutLandscapeRules(html)).not.toContain('flex-wrap:wrap');
  });

  it('hands the banner to the canvas, stacked for its side column in landscape (#909)', () => {
    const html = render('x'.repeat(70));
    const canvas = html.indexOf('data-testid="canvas"');
    expect(canvas).toBeGreaterThanOrEqual(0);
    expect(html.indexOf('data-testid="gartic-draw-banner"')).toBeGreaterThan(canvas);
    const landscape = bannerRules(html, LANDSCAPE);
    // A landscape phone is wider than 600 px, so this rule must come after the row layout.
    expect(landscape.at).toBeGreaterThan(bannerRules(html, '(min-width:600px)').at);
    expect(landscape.css).toContain('flex-direction:column');
    expect(html).toContain(`@media ${LANDSCAPE}{`);
    expect(withoutLandscapeRules(html)).not.toContain(LANDSCAPE);
  });
});
