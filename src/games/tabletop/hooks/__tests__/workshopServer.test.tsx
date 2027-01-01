// @vitest-environment happy-dom
/** Whether a Workshop import reports a server that does not answer (#2599). */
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
  ['nothing stored', () => undefined, false],
  // what "Reset to defaults" of Melodiq once stored
  ['the default address without a token', () => setHelperUrl('http://localhost:3000'), false],
  ['a paired server on this device', () => setHelperServer('http://localhost:3000', 'key'), true],
  ['an entered address', () => setHelperServer('http://nas:3000'), true],
])('%s', async (_name, store, reported) => {
  store();
  await show(<Workshop />);
  await act(() => workshop.loadMeta('2912345678'));
  expect(vi.mocked(fetchWorkshopDetails).mock.lastCall?.[3]).toBe(reported);
});
