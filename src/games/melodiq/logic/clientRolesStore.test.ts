import { describe, expect, it, vi } from 'vitest';
import { createClientRolesStore } from './clientRolesStore';

describe('clientRolesStore', () => {
  it('normalises loaded and set roles', () => {
    const store = createClientRolesStore(() => ({ a: 'singer', b: 'spectator', c: 'admin' }));
    expect(store.getRole('a')).toBe('guest');
    expect(store.getRole('b')).toBe('guest');
    expect(store.getRole('c')).toBe('admin');
    expect(store.getRole('unknown')).toBe('guest');
    store.setRole('d', 'singer');
    store.setRole('e', 'queue_manager');
    expect(store.getAll()).toEqual({
      a: 'guest',
      b: 'guest',
      c: 'admin',
      d: 'guest',
      e: 'queue_manager',
    });
  });

  it('loads lazily, once', () => {
    const load = vi.fn(() => ({ a: 'admin' }));
    const store = createClientRolesStore(load);
    expect(load).not.toHaveBeenCalled();
    store.getRole('a');
    store.getAll();
    expect(load).toHaveBeenCalledTimes(1);
  });

  it('notifies subscribers only when the roles change', () => {
    const store = createClientRolesStore(() => ({ a: 'admin' }));
    const listener = vi.fn();
    store.subscribe(listener);
    store.setRole('a', 'admin');
    store.replace({ a: 'admin' });
    store.setRole('x', 'singer'); // a new device, role guest: a change
    expect(listener).toHaveBeenCalledTimes(1);
    store.setRole('x', 'spectator'); // still guest
    expect(listener).toHaveBeenCalledTimes(1);
    store.setRole('a', 'guest');
    store.replace({});
    expect(listener).toHaveBeenCalledTimes(3);
  });

  it('saves every change and forgets a role', () => {
    const save = vi.fn();
    const store = createClientRolesStore(() => ({ a: 'admin', b: 'admin' }), save);
    store.forget('unknown');
    expect(save).not.toHaveBeenCalled();
    store.forget('a');
    expect(store.getRole('a')).toBe('guest');
    expect(save).toHaveBeenCalledWith({ b: 'admin' });
  });

  it('stops notifying after unsubscribe', () => {
    const store = createClientRolesStore();
    const listener = vi.fn();
    const off = store.subscribe(listener);
    store.setRole('a', 'admin');
    off();
    store.setRole('a', 'guest');
    expect(listener).toHaveBeenCalledTimes(1);
  });

  it('getAll returns a copy', () => {
    const store = createClientRolesStore(() => ({ a: 'admin' }));
    store.getAll().a = 'guest';
    expect(store.getRole('a')).toBe('admin');
  });
});
