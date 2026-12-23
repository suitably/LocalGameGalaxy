// @vitest-environment happy-dom
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { describe, expect, it, vi } from 'vitest';
import { useAsyncResource, type AsyncLoader } from './useAsyncResource';

Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });

describe('useAsyncResource: the signal of a load (#1300)', () => {
  const pending = () => vi.fn<AsyncLoader<number>>(() => new Promise(() => {}));
  const signalOf = (load: ReturnType<typeof pending>, call = 0) => load.mock.calls[call][0];
  let reload: () => Promise<void>;
  function Probe({ load }: { load: AsyncLoader<number> | null }) {
    const resource = useAsyncResource(load, 0);
    return <button ref={() => void (reload = resource.reload)} />;
  }

  it('is aborted by a new loader, a reload, no loader and unmounting', () => {
    const [a, b, c] = [pending(), pending(), pending()];
    const root = createRoot(document.createElement('div'));
    const show = (load: AsyncLoader<number> | null) =>
      act(() => root.render(<Probe load={load} />));

    show(a);
    expect(signalOf(a).aborted).toBe(false);
    show(b);
    expect(signalOf(a).aborted).toBe(true);
    expect(signalOf(b).aborted).toBe(false);

    act(() => void reload());
    expect(signalOf(b).aborted).toBe(true);
    expect(signalOf(b, 1).aborted).toBe(false);
    show(null);
    expect(signalOf(b, 1).aborted).toBe(true);

    show(c);
    expect(signalOf(c).aborted).toBe(false);
    act(() => root.unmount());
    expect(signalOf(c).aborted).toBe(true);
  });
});
