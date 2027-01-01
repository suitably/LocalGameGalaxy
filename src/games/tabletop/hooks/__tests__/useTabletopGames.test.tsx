// @vitest-environment happy-dom
/** #2144: why the server's games are missing, in the app language. */
import { act, useEffect } from 'react';
import { createRoot } from 'react-dom/client';
import { expect, it, vi } from 'vitest';
import { companionRequest } from '../../../../lib/companion/companionHttp';
import { CompanionRequestError } from '../../../../lib/companion/companionRequest';
import { isServerUnreachable } from '../../logic/tabletopServerApi';
import { useTabletopGames } from '../useTabletopGames';

vi.mock('react-i18next', () => {
  const t = (key: string, values?: { status?: number }) => `${key} ${values?.status ?? ''}`.trim();
  return { useTranslation: () => ({ t }) };
});
vi.mock('../../../../lib/companion/companionHttp', async (importOriginal) => ({
  ...(await importOriginal<object>()),
  companionRequest: vi.fn(),
}));
vi.mock('../../../../lib/companion/companionSettings', async (importOriginal) => ({
  ...(await importOriginal<object>()),
  companionConnection: () => ({ url: 'http://server', token: 'token' }),
}));

Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });

let error: string | null;
function Host() {
  const games = useTabletopGames();
  useEffect(() => {
    error = games.error;
  });
  return null;
}

it.each([
  [new CompanionRequestError(401, 'Invalid token'), 'games.tabletop.error_invalid_token'],
  [new CompanionRequestError(500, 'Scan failed'), 'games.tabletop.error_server_http 500'],
  [new CompanionRequestError(404, undefined, 'HTTP 404'), 'games.tabletop.error_server_http 404'],
  // the list recognises these and shows its own sentence (`isServerUnreachable`)
  [new TypeError('Failed to fetch'), 'Failed to fetch'],
  [new Error('API Request Timeout'), 'API Request Timeout'],
])('%s', async (failure, text) => {
  vi.mocked(companionRequest).mockRejectedValue(failure);
  const root = createRoot(document.createElement('div'));
  await act(async () => root.render(<Host />));
  expect(error).toBe(text);
  expect(isServerUnreachable(error)).toBe(!(failure instanceof CompanionRequestError));
  act(() => root.unmount());
});
