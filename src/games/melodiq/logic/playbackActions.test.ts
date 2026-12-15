import { afterEach, describe, expect, it, vi } from 'vitest';
import { callTvSongEnded, createHandlerRegistry, registerTvSongEnded } from './playbackActions';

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

  it('runs the other handlers when one throws', () => {
    const error = vi.spyOn(console, 'error').mockImplementation(() => {});
    const registry = createHandlerRegistry<number>('test');
    const after = vi.fn();
    registry.register(() => {
      throw new Error('boom');
    });
    registry.register(after);
    expect(() => registry.call(3)).not.toThrow();
    expect(after).toHaveBeenCalledWith(3);
    expect(error).toHaveBeenCalledTimes(1);
  });

  describe('warnWhenEmpty', () => {
    afterEach(() => vi.restoreAllMocks());

    it('warns for an empty call by default', () => {
      const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
      createHandlerRegistry<number>('test').call(1);
      expect(warn).toHaveBeenCalledTimes(1);
    });

    it('stays silent for an empty call when disabled', () => {
      const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
      createHandlerRegistry<number>('test', { warnWhenEmpty: false }).call(1);
      expect(warn).not.toHaveBeenCalled();
    });
  });
});

describe('TV song end', () => {
  it('reaches the registered handler until it unregisters', () => {
    const handler = vi.fn();
    const unregister = registerTvSongEnded(handler);
    callTvSongEnded();
    expect(handler).toHaveBeenCalledTimes(1);
    unregister();
    callTvSongEnded();
    expect(handler).toHaveBeenCalledTimes(1);
  });
});
