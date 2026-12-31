// @vitest-environment happy-dom
/** Why the test of the GitHub token failed, in the app's language (#2443). */
import { act } from 'react';
import { beforeEach, expect, it, vi } from 'vitest';
import { storage, STORAGE_KEYS } from '../../../lib/storage';
import { mountForTests } from '../../../lib/testing/mountForTests';
import { GitHubSettings } from './GitHubSettings';

vi.mock('react-i18next', async (original) => {
  const { localeT } = await import('../../../lib/testing/localeT');
  const german = { t: localeT('de'), i18n: { language: 'de' } };
  return {
    ...(await original<typeof import('react-i18next')>()),
    useTranslation: () => german,
  };
});

const show = mountForTests();
const fetchMock = vi.fn();
const answer = (status: number, body: string) =>
  fetchMock.mockResolvedValue(new Response(body, { status }));

const testToken = async () => {
  const test = [...document.querySelectorAll('button')].find(
    (b) => b.textContent === 'Testen & Speichern',
  );
  await act(async () => test!.click());
  return document.querySelector('[role=alert]')?.textContent;
};

beforeEach(async () => {
  storage.clear();
  storage.set(STORAGE_KEYS.GITHUB_TOKEN, 'ghp_some');
  vi.stubGlobal('fetch', fetchMock);
  await show(<GitHubSettings />);
});

it('says that GitHub refuses the token', async () => {
  answer(401, JSON.stringify({ message: 'Bad credentials' }));
  expect(await testToken()).toBe(
    'GitHub lehnt den Schlüssel ab oder ihm fehlen Rechte. (Bad credentials)',
  );
});

it('says that the repository was not found', async () => {
  answer(404, JSON.stringify({ message: 'Not Found' }));
  expect(await testToken()).toBe(
    'GitHub findet das Repository nicht, oder der Schlüssel hat keinen Zugriff darauf. (Not Found)',
  );
});

it('says that GitHub cannot be reached', async () => {
  fetchMock.mockRejectedValue(new TypeError('Failed to fetch'));
  expect(await testToken()).toBe('GitHub ist nicht erreichbar. Prüfe die Internetverbindung.');
});

it('names the status when a failing GitHub answers with a page', async () => {
  answer(502, '<html>Unicorn</html>');
  expect(await testToken()).toBe('Bei GitHub hat etwas nicht geklappt. (HTTP 502)');
});
