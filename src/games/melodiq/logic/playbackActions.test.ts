import { describe, expect, it, vi } from 'vitest';
import { createHandlerRegistry } from './playbackActions';

describe('createHandlerRegistry', () => {
  it('calls every registered handler with the arguments', () => {
    const registry = createHandlerRegistry<number>('test');
    const a = vi.fn();
    const b = vi.fn();
    registry.register(a);
    registry.register(b);
    registry.call(7);
    expect(a).toHaveBeenCalledWith(7);
    expect(b).toHaveBeenCalledWith(7);
  });

  it('stops calling a handler after it unregistered', () => {
    const registry = createHandlerRegistry<number>('test');
    const handler = vi.fn();
    const unregister = registry.register(handler);
    unregister();
    registry.call(1);
    expect(handler).not.toHaveBeenCalled();
  });

  it('ignores a call without handlers', () => {
    const registry = createHandlerRegistry<string>('test');
    expect(() => registry.call('x')).not.toThrow();
  });
});
