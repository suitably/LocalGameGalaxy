// @vitest-environment happy-dom
import { act } from 'react';
import { beforeEach, expect, it, vi } from 'vitest';
import { storage, STORAGE_KEYS } from '../../../lib/storage';
import { mountForTests } from '../../../lib/testing/mountForTests';
import { CollectionReport } from './CollectionReport';

vi.mock('react-i18next', async (original) => ({
  ...(await original<typeof import('react-i18next')>()),
  useTranslation: () => ({ t: (key: string) => key }),
}));

const show = mountForTests();
const issueLinks = () => document.querySelectorAll('a[href^="https://issue.test/"]').length;

beforeEach(() => storage.clear());

it('keeps the issue buttons above the open key form when the key is stored (#2493)', async () => {
  await show(
    <CollectionReport
      texts={{ hint: '', hintKey: '', sent: '', nothing: '' }}
      onSend={() => Promise.resolve('')}
      issueUrls={['https://issue.test/1', 'https://issue.test/2']}
      onClose={() => {}}
    >
      songs
    </CollectionReport>,
  );
  const setUp = [...document.querySelectorAll('button')].find(
    (b) => b.textContent === 'github.set_up',
  );
  await act(async () => setUp!.click());
  expect(issueLinks()).toBe(2);

  const input = document.querySelector<HTMLInputElement>('#github-pat-input')!;
  await act(async () => {
    input.focus();
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(input, 'ghp_x');
    input.dispatchEvent(new Event('input', { bubbles: true }));
  });
  await act(async () => input.blur());
  expect(storage.get(STORAGE_KEYS.GITHUB_TOKEN)).toBe('ghp_x');
  expect(issueLinks()).toBe(2);
});
