import { describe, expect, it, vi } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import { GarticAlbumReveal } from './GarticAlbumReveal';
import type { GarticBook, GarticGameState } from '../types';

vi.mock('react-i18next', () => ({
  useTranslation: () => ({
    t: (key: string, opts?: string | { defaultValue?: string }) =>
      (typeof opts === 'string' ? opts : opts?.defaultValue) ?? key,
  }),
}));
vi.mock('../../../modules/drawing', () => ({
  ExcalidrawViewer: ({ height }: { height: string }) => <div data-viewer-height={height} />,
}));

const book = (ownerId: string, ownerName: string): GarticBook => ({
  ownerId,
  ownerName,
  steps: [
    { type: 'prompt', authorId: ownerId, authorName: ownerName, content: 'a cat', timestamp: 1 },
    { type: 'drawing', authorId: 'x', authorName: 'Drawer', content: '{}', timestamp: 2 },
    { type: 'prompt', authorId: 'y', authorName: 'Guesser', content: 'a dog', timestamp: 3 },
  ],
});

const stateAt = (bookIndex: number, stepIndex: number): GarticGameState => ({
  id: 'g',
  roomId: 'ROOM',
  hostId: 'a',
  phase: 'reveal',
  roundIndex: 2,
  totalRounds: 3,
  players: [],
  books: [book('a', 'Anna'), book('b', 'Ben')],
  currentRevealBookIndex: bookIndex,
  currentRevealStepIndex: stepIndex,
  settings: { drawTimeSeconds: 60, guessTimeSeconds: 60 },
});

const render = (state: GarticGameState, isHost: boolean) =>
  renderToStaticMarkup(
    <GarticAlbumReveal state={state} isHost={isHost} onRestartGame={() => {}} />,
  );

const count = (html: string, pattern: RegExp) => html.match(pattern)?.length ?? 0;

describe('GarticAlbumReveal', () => {
  it('names the open album in its chip and the others by owner only', () => {
    const html = render(stateAt(1, 0), false);
    expect(html).toContain('Album von Ben');
    expect(html).not.toContain('Album von Anna');
    expect(html).toContain('Anna');
  });

  it('shows a guest only the steps the host has revealed', () => {
    const html = render(stateAt(0, 1), false);
    expect(html).toContain('a cat');
    expect(html).toContain('Drawer');
    expect(html).not.toContain('a dog');
    expect(html).toContain('2 / 3');
  });

  it('keeps the controls outside the scroll area so they stay on screen', () => {
    const html = render(stateAt(0, 2), true);
    const scrollStart = html.indexOf('data-testid="album-scroll"');
    const controlsStart = html.indexOf('data-testid="album-controls"');
    expect(scrollStart).toBeGreaterThan(-1);
    expect(controlsStart).toBeGreaterThan(scrollStart);
    // Every element opened inside the scroll area is closed again before the controls start.
    const between = html.slice(html.lastIndexOf('<div', scrollStart), controlsStart);
    const opened = count(between, /<div[\s>]/g) - 1; // minus the controls' own opening tag
    expect(count(between, /<\/div>/g)).toBe(opened);
  });

  it('gives the host step buttons and a guest none', () => {
    const host = render(stateAt(0, 0), true);
    expect(count(host, /<button/g)).toBe(2);
    // Icon-only on phones, so the step-back button needs its own name, distinct from the header's back arrow.
    expect(host).toContain('aria-label="Schritt zurück"');
    const guest = render(stateAt(0, 0), false);
    expect(guest).not.toContain('<button');
    expect(guest).toContain('Der Host steuert die Album-Show');
  });

  it('sizes the drawing by the viewport height instead of a fixed pixel height', () => {
    expect(render(stateAt(0, 1), false)).toMatch(/data-viewer-height="clamp\([^"]*dvh[^"]*\)"/);
  });
});
