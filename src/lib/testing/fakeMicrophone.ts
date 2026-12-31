import { vi } from 'vitest';

/** What `navigator.permissions.query` answers; `unsupported`: the browser cannot be asked. */
type FakePermission = PermissionState | 'unsupported';

/** A device with one microphone ("USB mic"); returns the recorder of its `getUserMedia` calls. */
export function fakeMicrophone(permission: FakePermission) {
  const status = Object.assign(new EventTarget(), { state: permission });
  const track = { stop: () => {}, getSettings: () => ({ deviceId: 'm1' }) };
  const getUserMedia = vi.fn(async () => {
    if (permission === 'denied') throw new DOMException('no', 'NotAllowedError');
    return { getAudioTracks: () => [track], getTracks: () => [track] };
  });
  const query = async () => {
    if (permission === 'unsupported') throw new TypeError('microphone is not a PermissionName');
    return status;
  };
  const define = (name: string, value: unknown) =>
    Object.defineProperty(navigator, name, { configurable: true, value });
  define('permissions', { query });
  define('mediaDevices', {
    getUserMedia,
    enumerateDevices: async () => [{ kind: 'audioinput', deviceId: 'm1', label: 'USB mic' }],
  });
  const node = () => ({ connect: () => {}, gain: { value: 1 }, getFloatTimeDomainData: () => {} });
  vi.stubGlobal(
    'AudioContext',
    class {
      state = 'running';
      sampleRate = 48_000;
      createAnalyser = node;
      createGain = node;
      createMediaStreamSource = node;
      close = async () => {};
    },
  );
  return {
    getUserMedia,
    /** The user changes the permission elsewhere, e.g. in the browser's site settings. */
    changePermission: (state: PermissionState) => {
      status.state = state;
      status.dispatchEvent(new Event('change'));
    },
    restore: () => {
      Reflect.deleteProperty(navigator, 'permissions');
      Reflect.deleteProperty(navigator, 'mediaDevices');
      vi.unstubAllGlobals();
    },
  };
}
