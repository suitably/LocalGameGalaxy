// @vitest-environment happy-dom
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { afterEach, describe, expect, it } from 'vitest';
import {
  getHelperToken,
  getHelperUrl,
  setHelperToken,
  setHelperUrl,
} from '../../../lib/companion/companionSettings';
import { usePhoneClientMessages } from './usePhoneClientMessages';

const HOST_SERVER = 'http://10.0.0.2:3000';

/** A phone that gets the host's helper address. */
const receiveHelperConfig = () => {
  const Phone = () => {
    const { handleMessage } = usePhoneClientMessages({
      getDeviceId: () => 'phone',
      setClientRole: () => {},
      setSinging: () => {},
      updateClientProfile: () => {},
    });
    return <button onClick={() => handleMessage({ type: 'helper_config', url: HOST_SERVER })} />;
  };
  const container = document.createElement('div');
  const root = createRoot(container);
  act(() => root.render(<Phone />));
  act(() => container.querySelector('button')?.click());
  act(() => root.unmount());
};

afterEach(() => localStorage.clear());

describe("the host's helper address on a phone", () => {
  it('is stored on a phone without a server key', () => {
    receiveHelperConfig();
    expect(getHelperUrl()).toBe(HOST_SERVER);
  });

  it('does not replace the server the phone has a key for', () => {
    setHelperUrl('http://own:3000');
    setHelperToken('own-key');
    receiveHelperConfig();
    expect([getHelperUrl(), getHelperToken()]).toEqual(['http://own:3000', 'own-key']);
  });
});
