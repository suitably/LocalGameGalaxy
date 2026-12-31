// @vitest-environment happy-dom
/** Why the word catalogue could not be published, in the app's language (#2443). */
import { act } from 'react';
import { MemoryRouter, useLocation } from 'react-router-dom';
import { beforeEach, expect, it, vi } from 'vitest';
import { storage, STORAGE_KEYS } from '../../../../lib/storage';
import { mountForTests } from '../../../../lib/testing/mountForTests';
import { DEFAULT_CATEGORIES, DEFAULT_WORDS } from '../../logic/lexicon';
import { PublishCatalogueTab } from './PublishCatalogueTab';

vi.mock('../../logic/db', () => import('../../logic/memoryDb.testUtils'));
vi.mock('react-i18next', async (original) => {
  const { localeT } = await import('../../../../lib/testing/localeT');
  const german = { t: localeT('de'), i18n: { language: 'de' } };
  return {
    ...(await original<typeof import('react-i18next')>()),
    useTranslation: () => german,
  };
});

const show = mountForTests();
const onClose = vi.fn();
const fetchMock = vi.fn();

const Address = () => {
  const { pathname, search } = useLocation();
  return <output>{pathname + search}</output>;
};
const button = (name: string) =>
  [...document.querySelectorAll('button')].find((b) => b.textContent === name);
const press = (name: string) => act(async () => button(name)!.click());
const alertText = () => [...document.querySelectorAll('[role=alert]')].at(-1)?.textContent;

beforeEach(() => {
  storage.clear();
  vi.clearAllMocks();
  vi.stubGlobal('fetch', fetchMock);
  vi.spyOn(console, 'error').mockImplementation(() => {});
});

/** After the key is stored: the tab reads it when it opens. */
const showTab = () =>
  show(
    <MemoryRouter>
      <PublishCatalogueTab
        categories={DEFAULT_CATEGORIES}
        words={DEFAULT_WORDS}
        onClose={onClose}
      />
      <Address />
    </MemoryRouter>,
  );

it('says that the key is missing and takes it on the spot', async () => {
  await showTab();
  expect(alertText()).toContain('Zum Einreichen braucht die App einen GitHub-Schlüssel');
  expect(button('Pull Request auf GitHub erstellen')).toHaveProperty('disabled', true);

  await press('GitHub-Schlüssel einrichten');
  const key = document.querySelector<HTMLInputElement>('#github-pat-input')!;
  await act(async () => {
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(key, 'ghp_new');
    key.dispatchEvent(new Event('input', { bubbles: true }));
  });
  await act(async () => key.blur());
  expect(storage.get(STORAGE_KEYS.GITHUB_TOKEN)).toBe('ghp_new');
  expect(button('Pull Request auf GitHub erstellen')).toHaveProperty('disabled', false);
  expect(onClose).not.toHaveBeenCalled();
});

it('says that GitHub refuses the token, with its reason as a detail', async () => {
  storage.set(STORAGE_KEYS.GITHUB_TOKEN, 'ghp_old');
  await showTab();
  fetchMock.mockResolvedValue(
    new Response(JSON.stringify({ message: 'Bad credentials' }), { status: 401 }),
  );
  await press('Pull Request auf GitHub erstellen');
  expect(alertText()).toContain(
    'GitHub lehnt den Schlüssel ab oder ihm fehlen Rechte. (Bad credentials)',
  );

  await press('Einstellungen öffnen');
  expect(onClose).toHaveBeenCalled();
  expect(document.querySelector('output')?.textContent).toBe(
    '/settings/integrations?highlight=pat',
  );
});

it('says that GitHub cannot be reached, without blaming the token', async () => {
  storage.set(STORAGE_KEYS.GITHUB_TOKEN, 'ghp_ok');
  await showTab();
  fetchMock.mockRejectedValue(new TypeError('Failed to fetch'));
  await press('Pull Request auf GitHub erstellen');
  expect(alertText()).toContain('GitHub ist nicht erreichbar. Prüfe die Internetverbindung.');
  expect(alertText()).not.toMatch(/Failed to fetch|Schlüssel/);
  expect(button('Einstellungen öffnen')).toBeUndefined();
});
