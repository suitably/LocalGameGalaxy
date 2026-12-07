import { renderToString } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { isResourceLoading, useAsyncResource, type AsyncLoader } from './useAsyncResource';

const loadA: AsyncLoader<number> = () => Promise.resolve(1);

describe('isResourceLoading', () => {
  const key = (generation: number, request: number) => ({ generation, request });

  it('is off without a loader', () => {
    expect(isResourceLoading(false, key(0, 0), key(-1, 0))).toBe(false);
    expect(isResourceLoading(false, key(2, 3), key(1, 1))).toBe(false);
  });

  it('is on until the result for this loader and request arrived', () => {
    expect(isResourceLoading(true, key(0, 0), key(-1, 0))).toBe(true);
    expect(isResourceLoading(true, key(0, 0), key(0, 0))).toBe(false);
    // reload() bumped the request
    expect(isResourceLoading(true, key(0, 1), key(0, 0))).toBe(true);
    // a new key gives a new loader
    expect(isResourceLoading(true, key(1, 0), key(0, 0))).toBe(true);
    // the same loader back after null (A → null → A) is a new generation, not its old result
    expect(isResourceLoading(true, key(2, 0), key(0, 0))).toBe(true);
  });
});

describe('useAsyncResource first render', () => {
  const Probe = ({ load }: { load: AsyncLoader<number> | null }) => {
    const { data, loading, error } = useAsyncResource(load, 0);
    return <i data-data={data} data-loading={String(loading)} data-error={String(error)} />;
  };

  it('starts loading with the initial data when a loader is given', () => {
    const html = renderToString(<Probe load={loadA} />);
    expect(html).toContain('data-data="0"');
    expect(html).toContain('data-loading="true"');
    expect(html).toContain('data-error="null"');
  });

  it('is idle without a loader', () => {
    expect(renderToString(<Probe load={null} />)).toContain('data-loading="false"');
  });
});
