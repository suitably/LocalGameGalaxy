import { renderToStaticMarkup } from 'react-dom/server';
import { MemoryRouter } from 'react-router-dom';
import { describe, expect, it, vi } from 'vitest';
import { BackgroundPlayerContext, type BackgroundPlayer } from '../../context/backgroundPlayerCore';
import { BackgroundPlayerButton } from './BackgroundPlayerButton';
import { BackgroundPlayerPanel } from './BackgroundPlayerPanel';

vi.mock('react-i18next', () => ({
  useTranslation: () => ({
    t: (key: string, opts?: Record<string, string>) =>
      opts ? `${key} ${Object.values(opts).join(' ')}` : key,
  }),
}));

const player = (over: Partial<BackgroundPlayer> = {}): BackgroundPlayer => ({
  id: 'melodiq',
  source: 'Melodiq',
  title: 'Song',
  subtitle: 'Artist',
  isPlaying: true,
  path: '/games/melodiq',
  onTogglePlay: () => {},
  onNext: () => {},
  ...over,
});

const header = (value: BackgroundPlayer | null) =>
  renderToStaticMarkup(
    <MemoryRouter>
      <BackgroundPlayerContext.Provider value={value}>
        <BackgroundPlayerButton iconSize="medium" />
      </BackgroundPlayerContext.Provider>
    </MemoryRouter>,
  );

const panel = (value: BackgroundPlayer) =>
  renderToStaticMarkup(<BackgroundPlayerPanel player={value} onOpen={() => {}} />);

describe('BackgroundPlayerButton', () => {
  it('renders nothing while no hidden game plays', () => {
    expect(header(null)).toBe('');
  });

  it('is one named header button while a hidden game has a song', () => {
    const html = header(player());
    expect(html.match(/<button/g)).toHaveLength(1);
    expect(html).toContain('aria-label="background_player.button Song"');
  });

  it('says paused, not now playing, while the song is paused (#913)', () => {
    const html = header(player({ isPlaying: false }));
    expect(html).toContain('aria-label="background_player.button_paused Song"');
  });
});

describe('BackgroundPlayerPanel', () => {
  it('shows the song, pause, next and the way back while playing', () => {
    const html = panel(player());
    expect(html).toContain('Song');
    expect(html).toContain('Artist');
    expect(html).toContain('aria-label="common.a11y.pause"');
    expect(html).toContain('aria-label="common.a11y.next"');
    expect(html).toContain('background_player.open Melodiq');
  });

  it('offers play while paused and no next without a handler', () => {
    const html = panel(player({ isPlaying: false, onNext: undefined }));
    expect(html).toContain('aria-label="common.a11y.play"');
    expect(html).not.toContain('common.a11y.pause');
    expect(html).not.toContain('common.a11y.next');
    expect(html).toMatch(/role="status"><\/div>/);
  });

  it("shows the game's notice as a status line (#913)", () => {
    const html = panel(player({ isPlaying: false, notice: 'Score waiting in Melodiq' }));
    expect(html).toMatch(/role="status">(<style[^<]*<\/style>)?<p[^>]*>Score waiting in Melodiq</);
  });
});
