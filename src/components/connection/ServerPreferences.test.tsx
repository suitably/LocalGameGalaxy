// @vitest-environment happy-dom
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { companionRequest } from '../../lib/companion/companionHttp';
import { ServerPreferences } from './ServerPreferences';

vi.mock('react-i18next', () => {
  const t = (key: string) => key;
  return { useTranslation: () => ({ t }), initReactI18next: { type: '3rdParty', init: () => {} } };
});
vi.mock('../../lib/companion/companionHttp', () => ({ companionRequest: vi.fn() }));
vi.mock('../../lib/companion/useServerCanManage', () => ({ useServerCanManage: () => true }));

Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });

const request = vi.mocked(companionRequest);
const toggle = () => document.querySelector<HTMLInputElement>('input[type="checkbox"]')!;

describe('ServerPreferences', () => {
  let root: Root;
  const render = () => act(async () => root.render(<ServerPreferences />));

  beforeEach(() => {
    root = createRoot(document.body.appendChild(document.createElement('div')));
  });
  afterEach(() => {
    act(() => root.unmount());
    document.body.innerHTML = '';
    request.mockReset();
  });

  it('offers no change after a failed load, until a retry works', async () => {
    request.mockRejectedValueOnce(new Error('boom'));
    await render();
    expect(toggle().disabled).toBe(true);

    request.mockResolvedValueOnce({ defaultDownloadMode: 'mp4', autoVocalSeparation: true });
    const retry = [...document.querySelectorAll('button')].find(
      (b) => b.textContent === 'common.retry',
    )!;
    await act(async () => retry.click());
    expect(toggle()).toMatchObject({ disabled: false, checked: true });
  });

  it('sends only the changed field and takes a refused change back', async () => {
    request.mockResolvedValueOnce({ defaultDownloadMode: 'mp4', autoVocalSeparation: false });
    await render();
    request.mockRejectedValueOnce(new Error('refused'));
    await act(async () => toggle().click());
    expect(request).toHaveBeenLastCalledWith('/api/config/preferences', {
      method: 'POST',
      body: JSON.stringify({ autoVocalSeparation: true }),
    });
    expect(toggle().checked).toBe(false);
  });
});
