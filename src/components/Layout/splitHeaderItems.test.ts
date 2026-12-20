import { describe, expect, it } from 'vitest';
import { splitHeaderItems } from './splitHeaderItems';

const mk = (label: string, showAlways = false) => ({ label, action: () => {}, showAlways });
const items = [mk('a', true), mk('b', true), mk('c'), mk('d', true)];
const labels = (l: { label: string }[]) => l.map((i) => i.label);

describe('splitHeaderItems', () => {
  it('desktop shows everything', () => {
    const r = splitHeaderItems(items, { isDesktop: true, isPhone: false });
    expect(labels(r.toolbar)).toEqual(['a', 'b', 'c', 'd']);
    expect(r.overflow).toEqual([]);
  });
  it('tablet keeps all showAlways items', () => {
    const r = splitHeaderItems(items, { isDesktop: false, isPhone: false });
    expect(labels(r.toolbar)).toEqual(['a', 'b', 'd']);
    expect(labels(r.overflow)).toEqual(['c']);
  });
  it('phone caps toolbar at two, in order', () => {
    const r = splitHeaderItems(items, { isDesktop: false, isPhone: true });
    expect(labels(r.toolbar)).toEqual(['a', 'b']);
    expect(labels(r.overflow)).toEqual(['c', 'd']);
  });
});
