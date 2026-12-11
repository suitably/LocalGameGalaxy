import { beforeEach, describe, expect, it } from 'vitest';
import { storage, STORAGE_KEYS } from '../../../lib/storage';
import { getRoleForDevice, readRoles } from './clientRoles';

describe('clientRoles', () => {
  beforeEach(() => storage.clear());

  it('defaults to singer without stored data or an id', () => {
    expect(readRoles()).toEqual({});
    expect(getRoleForDevice('dev')).toBe('singer');
    expect(getRoleForDevice(undefined)).toBe('singer');
  });

  it('returns the stored role of a device', () => {
    storage.setJson(STORAGE_KEYS.MELODIQ_CLIENT_ROLES, { dev: 'admin' });
    expect(getRoleForDevice('dev')).toBe('admin');
    expect(getRoleForDevice('other')).toBe('singer');
  });

  it('survives corrupt storage', () => {
    storage.set(STORAGE_KEYS.MELODIQ_CLIENT_ROLES, '{nope');
    expect(readRoles()).toEqual({});
  });
});
