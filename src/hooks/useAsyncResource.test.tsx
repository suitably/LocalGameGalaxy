import { renderToString } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { isResourceLoading, useAsyncResource, type AsyncLoader } from './useAsyncResource';

const loadA: AsyncLoader<number> = () => Promise.resolve(1);
const loadB: AsyncLoader<number> = () => Promise.resolve(2);

describe('isResourceLoading', () => {
  it('is off without a loader', () => {
    expect(isResourceLoading(null, 0, { load: null, request: 0 })).toBe(false);
    expect(isResourceLoading(null, 3, { load: loadA, request: 1 })).toBe(false);
  });

  it('is on until the result for this loader and request arrived', () => {
    expect(isResourceLoading(loadA, 0, { load: null, request: 0 })).toBe(true);
    expect(isResourceLoading(loadA, 0, { load: loadA, request: 0 })).toBe(false);
    // reload() bumped the request
    expect(isResourceLoading(loadA, 1, { load: loadA, request: 0 })).toBe(true);
    // a new key gives a new loader
    expect(isResourceLoading(loadB, 0, { load: loadA, request: 0 })).toBe(true);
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
