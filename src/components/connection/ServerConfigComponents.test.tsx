import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { renderToString } from 'react-dom/server';
import { ServerDirectoryBrowser } from './ServerDirectoryBrowser';
import { ServerDirectoryManager } from './ServerDirectoryManager';
import { ServerUsdbConfig } from './ServerUsdbConfig';
import { ServerPreferences } from './ServerPreferences';
import { storage } from '../../lib/storage';
import { localeT } from '../../lib/testing/localeT';

const en = localeT('en');

// Mock i18next
vi.mock('react-i18next', async () => {
  const { localeT } = await import('../../lib/testing/localeT');
  return { useTranslation: () => ({ t: localeT('en'), i18n: { language: 'en' } }) };
});

// Mock melodiqFetch from ../../lib/companion/melodiqFetch
const mockMelodiqFetch = vi.fn();
vi.mock('../../lib/companion/melodiqFetch', () => ({
  melodiqFetch: (...args: unknown[]) => mockMelodiqFetch(...args),
}));

describe('Server Config Components', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    storage.setHelperActive(true);
    storage.setHelperToken('test-token');
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  describe('ServerDirectoryBrowser', () => {
    it('renders dialog when open is true', () => {
      mockMelodiqFetch.mockResolvedValueOnce({
        current: '/home/music',
        dirs: ['..', 'Pop', 'Rock'],
      });

      const html = renderToString(
        <ServerDirectoryBrowser
          open={true}
          disablePortal={true}
          onClose={() => {}}
          onSelect={() => {}}
          initialPath="/home/music"
        />,
      );

      expect(html).toContain(en('server.browser.title'));
      expect(html).toContain(en('server.browser.select_current'));
    });

    it('does not render dialog content when open is false', () => {
      const html = renderToString(
        <ServerDirectoryBrowser open={false} onClose={() => {}} onSelect={() => {}} />,
      );

      expect(html).not.toContain(en('server.browser.select_current'));
    });
  });

  describe('Visibility based on storage.isHelperActive()', () => {
    it('renders ServerDirectoryManager when helper is active', () => {
      storage.setHelperActive(true);
      const html = renderToString(<ServerDirectoryManager />);
      expect(html).toContain(en('server.directories.title'));
      expect(html).toContain(en('server.directories.download_dir_title'));
    });

    it('renders null for ServerDirectoryManager when helper is inactive', () => {
      storage.setHelperActive(false);
      const html = renderToString(<ServerDirectoryManager />);
      expect(html).toBe('');
    });

    it('renders ServerUsdbConfig when helper is active', () => {
      storage.setHelperActive(true);
      const html = renderToString(<ServerUsdbConfig />);
      expect(html).toContain(en('server.usdb.title'));
    });

    it('renders missing credentials alert when autoFocusUsdb is true and not configured', () => {
      storage.setHelperActive(true);
      const html = renderToString(<ServerUsdbConfig autoFocusUsdb={true} />);
      expect(html).toContain(en('server.usdb.title'));
      expect(html).toContain(en('server.usdb.missing_title'));
    });

    it('renders null for ServerUsdbConfig when helper is inactive', () => {
      storage.setHelperActive(false);
      const html = renderToString(<ServerUsdbConfig />);
      expect(html).toBe('');
    });

    it('renders ServerPreferences when helper is active', () => {
      storage.setHelperActive(true);
      const html = renderToString(<ServerPreferences />);
      expect(html).toContain(en('server.preferences.title'));
      expect(html).toContain(en('server.preferences.download_mode'));
    });

    it('renders null for ServerPreferences when helper is inactive', () => {
      storage.setHelperActive(false);
      const html = renderToString(<ServerPreferences />);
      expect(html).toBe('');
    });
  });
});
