import { describe, it, expect, vi } from 'vitest';
import { renderToString } from 'react-dom/server';
import type { SongMeta } from '../../db';
import { markSongStarting } from '../../hooks/startingSongStore';
import { ScoreBoardFooter } from './ScoreBoardFooter';

vi.mock('react-i18next', () => ({
  useTranslation: () => ({ t: (key: string) => key }),
}));

const base = {
  queueLength: 2,
  nextTitle: 'Next Song',
  countdown: null,
  onExit: () => {},
  onCancelAutoPlay: () => {},
};

describe('ScoreBoardFooter', () => {
  it('offers no continue or next to a passive phone, only the main menu', () => {
    const html = renderToString(<ScoreBoardFooter {...base} isPassive onMainMenu={() => {}} />);
    expect(html).toContain('melodiq.scoreboard_waiting_host');
    expect(html).toContain('melodiq.scoreboard_main_menu');
    expect(html).not.toContain('melodiq.scoreboard_next_song');
    expect(html).not.toContain('melodiq.scoreboard_continue');
  });

  it('shows no main menu button on a passive screen without one (TV)', () => {
    const html = renderToString(<ScoreBoardFooter {...base} isPassive />);
    expect(html).not.toContain('melodiq.scoreboard_main_menu');
  });

  it('lets the host continue to the next song', () => {
    const html = renderToString(<ScoreBoardFooter {...base} />);
    expect(html).toContain('melodiq.scoreboard_next_song');
    expect(html).not.toContain('disabled=""');
  });

  it('waits while the next song is starting, so a second tap skips nothing (#2257)', () => {
    const unmark = markSongStarting({ id: 'b', title: 'B', artist: 'X' } as SongMeta);
    const html = renderToString(<ScoreBoardFooter {...base} />);
    unmark();
    expect(html).toContain('melodiq.song_starting');
    expect(html).toContain('disabled=""');
    expect(html).not.toContain('melodiq.scoreboard_next_song');
  });
});
