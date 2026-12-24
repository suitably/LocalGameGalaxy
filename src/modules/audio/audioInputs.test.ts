import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { storage, STORAGE_KEYS } from '../../lib/storage';
import {
  enableOnlyMicrophone,
  onlyMicrophone,
  requestAudioInputs,
  slotsWithMicrophone,
} from './audioInputs';

const ids = (...list: string[]) => list.map((deviceId) => ({ deviceId }));

describe('onlyMicrophone', () => {
  it("sees through Chrome's aliases for the system's choice", () => {
    expect(onlyMicrophone(ids('default', 'communications', 'usb'))).toBe('usb');
    expect(onlyMicrophone(ids('default'))).toBe('default');
  });
  it('is null without a microphone, without ids (no permission) and with several', () => {
    expect(onlyMicrophone([])).toBeNull();
    expect(onlyMicrophone(ids(''))).toBeNull();
    expect(onlyMicrophone(ids('default', 'usb', 'webcam'))).toBeNull();
  });
});

describe('slotsWithMicrophone', () => {
  it('keeps the first enabled microphone and fills only an empty first slot', () => {
    expect(slotsWithMicrophone(['usb', 'webcam'], 'default')).toEqual(['usb', 'webcam']);
    expect(slotsWithMicrophone([], 'default')).toEqual(['default']);
    expect(slotsWithMicrophone(['', 'usb', 'webcam'], 'usb')).toEqual(['usb', 'webcam']);
  });
});

describe('enableOnlyMicrophone (#1285)', () => {
  const slots = () => storage.getJson(STORAGE_KEYS.MELODIQ_MIC_SLOTS, null);
  beforeEach(() => storage.remove(STORAGE_KEYS.MELODIQ_MIC_SLOTS));

  it('switches the only microphone on when none was ever chosen', () => {
    expect(enableOnlyMicrophone(ids('default', 'usb'))).toEqual(['usb']);
    expect(slots()).toEqual(['usb']);
  });
  it('leaves several microphones and one switched off by hand alone', () => {
    expect(enableOnlyMicrophone(ids('usb', 'webcam'))).toBeNull();
    expect(slots()).toBeNull();
    storage.setJson(STORAGE_KEYS.MELODIQ_MIC_SLOTS, []);
    expect(enableOnlyMicrophone(ids('usb'))).toBeNull();
    expect(slots()).toEqual([]);
  });
});

describe('requestAudioInputs', () => {
  afterEach(() => vi.unstubAllGlobals());

  it("names the browser's default among several and closes the microphone again", async () => {
    const stop = vi.fn();
    const track = { stop, getSettings: () => ({ deviceId: 'webcam' }) };
    vi.stubGlobal('navigator', {
      mediaDevices: {
        getUserMedia: async () => ({ getAudioTracks: () => [track], getTracks: () => [track] }),
        enumerateDevices: async () => [
          { kind: 'audioinput', deviceId: 'usb', label: 'USB' },
          { kind: 'audioinput', deviceId: 'webcam', label: 'Webcam' },
          { kind: 'videoinput', deviceId: 'cam', label: 'Camera' },
        ],
      },
    });
    const { devices, defaultId } = await requestAudioInputs();
    expect(devices.map((d) => d.deviceId)).toEqual(['usb', 'webcam']);
    expect(defaultId).toBe('webcam');
    expect(stop).toHaveBeenCalledOnce();
    expect(storage.getJson(STORAGE_KEYS.MELODIQ_MIC_ORIGINAL_NAMES, {})).toEqual({
      usb: 'USB',
      webcam: 'Webcam',
    });
  });
});
