import { afterAll, describe, expect, it, vi } from 'vitest';

// Melodiq reads `window.location` at import time; the node test environment has no window.
vi.stubGlobal('window', { location: { search: '' } });

describe('game settings sections', { timeout: 30000 }, () => {
  afterAll(() => vi.unstubAllGlobals());

  it('are declared by the games that have settings, in display order', async () => {
    const { gameRegistry } = await import('../gameRegistry');
    const sections = Object.fromEntries(
      gameRegistry
        .getGames()
        .filter((g) => g.settings)
        .map((g) => [
          g.id,
          g.settings!.sections.map(({ id, titleKey, audience }) => ({ id, titleKey, audience })),
        ]),
    );
    expect(sections).toEqual({
      wordle: [{ id: 'gameplay', titleKey: 'settings.sections.gameplay', audience: undefined }],
      'melodiq-notes': [
        { id: 'sounds', titleKey: 'settings.sections.sounds', audience: undefined },
      ],
      melodiq: [
        { id: 'sound', titleKey: 'melodiq.settings_panel.sections.sound', audience: 'host' },
        { id: 'profiles', titleKey: 'settings.sections.profiles', audience: 'host' },
        { id: 'lyrics', titleKey: 'melodiq.settings_panel.sections.lyrics', audience: 'host' },
        { id: 'screen', titleKey: 'melodiq.settings_panel.sections.screen', audience: 'host' },
        { id: 'scoring', titleKey: 'melodiq.settings_panel.sections.scoring', audience: 'host' },
        { id: 'songlist', titleKey: 'melodiq.settings_panel.sections.songlist', audience: 'host' },
        { id: 'advanced', titleKey: 'melodiq.settings_panel.advanced', audience: 'host' },
        { id: 'client', titleKey: 'settings.sections.client', audience: 'client' },
      ],
    });
  });
});
