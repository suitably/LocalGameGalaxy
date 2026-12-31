// @vitest-environment happy-dom
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { fakeMicrophone } from '../../lib/testing/fakeMicrophone';
import { AudioInputSettings } from './AudioInputSettings';
import { requestAudioInputs } from './audioInputs';

vi.mock('react-i18next', () => ({
  useTranslation: () => ({ t: (key: string) => key }),
  initReactI18next: { type: '3rdParty', init: () => {} },
}));
vi.mock('./audioInputs', () => ({ requestAudioInputs: vi.fn(), enableOnlyMicrophone: vi.fn() }));

Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });

describe('AudioInputSettings without a usable microphone', () => {
  let root: Root;
  let mic: ReturnType<typeof fakeMicrophone>;
  const host = document.createElement('div');
  const render = () => act(async () => root.render(<AudioInputSettings />));

  beforeEach(() => {
    mic = fakeMicrophone('granted');
    root = createRoot(host);
    vi.spyOn(console, 'error').mockImplementation(() => {});
  });
  afterEach(() => {
    act(() => root.unmount());
    mic.restore();
    vi.restoreAllMocks();
  });

  it.each([
    ['NotAllowedError', 'settings.audio.mic_denied'],
    ['NotFoundError', 'settings.audio.mic_unavailable'],
  ])('says why after %s', async (name, message) => {
    vi.mocked(requestAudioInputs).mockRejectedValue(Object.assign(new Error('x'), { name }));
    await render();
    expect(host.textContent).toContain(message);
  });

  it('says that there is no microphone when the list is empty', async () => {
    vi.mocked(requestAudioInputs).mockResolvedValue({ devices: [], defaultId: 'default' });
    await render();
    expect(host.textContent).toContain('settings.audio.no_devices');
  });
});
