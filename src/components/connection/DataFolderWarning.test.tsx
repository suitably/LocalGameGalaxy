import { renderToString } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';
import { DataFolderAlert } from './DataFolderWarning';
import { pickUnmounted } from './useUnmountedDataFolders';
import type { DataFolderCheckResponse } from './serverConfigTypes';

vi.mock('react-i18next', () => ({
  useTranslation: () => ({ t: (key: string) => key }),
}));

const check: DataFolderCheckResponse = {
  container: true,
  unmounted: [
    { kind: 'library', path: '/music' },
    { kind: 'download', path: '/music' },
  ],
};

describe('pickUnmounted', () => {
  it('returns every unmounted folder without kinds', () => {
    expect(pickUnmounted(check)).toEqual(check.unmounted);
  });

  it('keeps only the asked kinds', () => {
    expect(pickUnmounted(check, ['download'])).toEqual([{ kind: 'download', path: '/music' }]);
    expect(pickUnmounted(check, ['notes'])).toEqual([]);
  });

  it('is empty for a missing or malformed response (older server)', () => {
    expect(pickUnmounted(null)).toEqual([]);
    expect(pickUnmounted({ container: false } as unknown as DataFolderCheckResponse)).toEqual([]);
  });
});

describe('DataFolderAlert', () => {
  it('names each unmounted folder with its kind and explains the risk', () => {
    const html = renderToString(<DataFolderAlert folders={check.unmounted} />);
    expect(html).toContain('server.data_folders.title');
    expect(html).toContain('server.data_folders.kind.library');
    expect(html).toContain('server.data_folders.kind.download');
    expect(html).toContain('/music');
    expect(html).toContain('server.data_folders.explanation');
  });

  it('renders nothing when every folder is on a volume', () => {
    expect(renderToString(<DataFolderAlert folders={[]} />)).toBe('');
  });
});
