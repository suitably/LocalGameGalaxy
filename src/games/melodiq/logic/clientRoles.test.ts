import { beforeEach, describe, expect, it } from 'vitest';
import { storage, STORAGE_KEYS } from '../../../lib/storage';
import { getRoleForDevice, normalizeRole, readRoles } from './clientRoles';

describe('clientRoles', () => {
  beforeEach(() => storage.clear());

  it('defaults to guest without stored data or an id', () => {
    expect(readRoles()).toEqual({});
    expect(getRoleForDevice('dev')).toBe('guest');
    expect(getRoleForDevice(undefined)).toBe('guest');
  });

  it('returns the stored role of a device', () => {
    storage.setJson(STORAGE_KEYS.MELODIQ_CLIENT_ROLES, { dev: 'admin' });
    expect(getRoleForDevice('dev')).toBe('admin');
    expect(getRoleForDevice('other')).toBe('guest');
  });

  it('reads a stored former singer role as guest', () => {
    storage.setJson(STORAGE_KEYS.MELODIQ_CLIENT_ROLES, { a: 'singer', b: 'queue_manager' });
    expect(readRoles()).toEqual({ a: 'guest', b: 'queue_manager' });
    expect(getRoleForDevice('a')).toBe('guest');
  });

  it('normalises roles from the wire', () => {
    expect(normalizeRole('singer')).toBe('guest');
    expect(normalizeRole('spectator')).toBe('guest');
    expect(normalizeRole(undefined)).toBe('guest');
    expect(normalizeRole('admin')).toBe('admin');
    expect(normalizeRole('queue_contributor')).toBe('queue_contributor');
  });

  it('survives corrupt storage', () => {
    storage.set(STORAGE_KEYS.MELODIQ_CLIENT_ROLES, '{nope');
    expect(readRoles()).toEqual({});
  });
});
