// @vitest-environment happy-dom
/** Which server a Workshop import asks, and so reports when it does not answer (#2598, #2599). */
import { act, useEffect } from 'react';
import { beforeEach, expect, it, vi } from 'vitest';
import { setHelperServer, setHelperUrl } from '../../../../lib/companion/companionSettings';
import { storage } from '../../../../lib/storage';
import { mountForTests } from '../../../../lib/testing/mountForTests';
import { fetchWorkshopDetails } from '../../logic/steamWorkshopApi';
import { useWorkshopImport } from '../useWorkshopImport';

vi.mock('../../logic/steamWorkshopApi', async (original) => ({
  ...(await original<object>()),
  fetchWorkshopDetails: vi.fn(async () => ({ id: '2912345678', title: 'Workshop game' })),
}));
vi.mock('react-i18next', async (original) => ({
  ...(await original<object>()),
  useTranslation: () => ({ t: (key: string) => key }),
}));

const show = mountForTests();
let workshop: ReturnType<typeof useWorkshopImport>;
function Workshop() {
  const result = useWorkshopImport();
  useEffect(() => {
    workshop = result;
  });
  return null;
}

beforeEach(() => storage.clear());

it.each([
  ['nothing stored', () => undefined, undefined],
  // what "Reset to defaults" of Melodiq once stored
  ['the default address without a token', () => setHelperUrl('http://localhost:3000'), undefined],
  [
    'a paired server on this device',
    () => setHelperServer('http://localhost:3000', 'key'),
    'http://localhost:3000',
  ],
  ['an entered address', () => setHelperServer('http://nas:3000'), 'http://nas:3000'],
])('%s', async (_name, store, asked) => {
  store();
  await show(<Workshop />);
  await act(() => workshop.loadMeta('2912345678'));
  expect(vi.mocked(fetchWorkshopDetails).mock.lastCall?.[1]).toBe(asked);
});
