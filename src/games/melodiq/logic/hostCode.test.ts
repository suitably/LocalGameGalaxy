import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { storage, STORAGE_KEYS } from '../../../lib/storage';
import { formerHostCodes, ownHostCode } from './hostCode';

vi.mock(
  'mqtt',
  async () => (await import('../../../modules/sync/testing/fakeMqttBroker')).fakeMqttModule,
);

const clear = () => {
  storage.remove(STORAGE_KEYS.MELODIQ_PARTY_ID);
  storage.remove(STORAGE_KEYS.HOST_ROOM_CODE);
};
beforeEach(clear);
afterEach(clear);

describe('the code of the Melodiq host (#1268)', () => {
  it('is the code of the party room of this device', () => {
    const code = ownHostCode();
    expect(code).toMatch(/^[A-Z0-9]{6}$/);
    expect(storage.get(STORAGE_KEYS.HOST_ROOM_CODE)).toBe(code);
    expect(ownHostCode()).toBe(code);
    expect(formerHostCodes(code, code)).toEqual([]);
  });

  it('keeps the old Melodiq code on a device that never had a party room', () => {
    storage.set(STORAGE_KEYS.MELODIQ_PARTY_ID, 'OLD123');
    expect(ownHostCode()).toBe('OLD123');
    expect(storage.get(STORAGE_KEYS.HOST_ROOM_CODE)).toBe('OLD123');
    expect(formerHostCodes('OLD123', 'OLD123')).toEqual([]);
  });

  it('keeps an existing room code and forwards the old Melodiq code', () => {
    storage.set(STORAGE_KEYS.MELODIQ_PARTY_ID, 'OLD123');
    storage.set(STORAGE_KEYS.HOST_ROOM_CODE, 'FAMILIE');
    expect(ownHostCode()).toBe('FAMILIE');
    expect(formerHostCodes('FAMILIE', 'FAMILIE')).toEqual(['OLD123']);
    expect(formerHostCodes('TAKEN1', 'FAMILIE')).toEqual(['FAMILIE', 'OLD123']);
    expect(storage.get(STORAGE_KEYS.MELODIQ_PARTY_ID)).toBe('OLD123');
  });
});
