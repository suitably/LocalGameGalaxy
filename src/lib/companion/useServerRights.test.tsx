// @vitest-environment happy-dom
import { act, useEffect } from 'react';
import { createRoot } from 'react-dom/client';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { companionRequest } from './companionHttp';
import { notifyServerConnectionChanged } from './companionSettingsEvents';
import { ALL_SERVER_RIGHTS, useServerRights, type ServerRights } from './useServerRights';

vi.mock('./companionHttp', () => ({ companionRequest: vi.fn() }));
vi.mock('./companionSettings', () => ({
  companionConnection: () => ({ url: 'http://server', token: 'token' }),
}));

Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });

let rights: ServerRights;
function Host() {
  const current = useServerRights();
  useEffect(() => {
    rights = current;
  });
  return null;
}
const root = () => createRoot(document.createElement('div'));
let mounted: ReturnType<typeof root>;
beforeEach(() => {
  mounted = root();
});
afterEach(() => act(() => mounted.unmount()));

it('reports the rights of the key and asks again when the connection changes', async () => {
  const guest = { allowManagement: false, allowSongDeletion: false, allowSongEditing: false };
  vi.mocked(companionRequest).mockResolvedValue(guest);
  await act(async () => mounted.render(<Host />));
  expect(rights).toEqual(guest);

  vi.mocked(companionRequest).mockResolvedValue({ ...guest, allowSongEditing: true });
  await act(async () => notifyServerConnectionChanged());
  expect(rights).toEqual({ ...guest, allowSongEditing: true });

  vi.mocked(companionRequest).mockRejectedValue(new Error('offline'));
  await act(async () => notifyServerConnectionChanged());
  expect(rights).toEqual(ALL_SERVER_RIGHTS);
});

it('hides nothing for a right an older server does not report', async () => {
  vi.mocked(companionRequest).mockResolvedValue({ allowManagement: false });
  await act(async () => mounted.render(<Host />));
  expect(rights).toEqual({ ...ALL_SERVER_RIGHTS, allowManagement: false });
});
