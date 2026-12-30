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
  it('maxPhoneItems lowers the phone cap', () => {
    const r = splitHeaderItems(items, { isDesktop: false, isPhone: true, maxPhoneItems: 1 });
    expect(labels(r.toolbar)).toEqual(['a']);
    expect(labels(r.overflow)).toEqual(['b', 'c', 'd']);
  });
  it('maxPhoneItems does not affect tablet or desktop', () => {
    const t = splitHeaderItems(items, { isDesktop: false, isPhone: false, maxPhoneItems: 1 });
    expect(labels(t.toolbar)).toEqual(['a', 'b', 'd']);
    const d = splitHeaderItems(items, { isDesktop: true, isPhone: false, maxPhoneItems: 0 });
    expect(labels(d.toolbar)).toEqual(['a', 'b', 'c', 'd']);
  });
  it('maxPhoneItems 0 moves every action to overflow', () => {
    const r = splitHeaderItems(items, { isDesktop: false, isPhone: true, maxPhoneItems: 0 });
    expect(r.toolbar).toEqual([]);
    expect(labels(r.overflow)).toEqual(['a', 'b', 'c', 'd']);
  });
  it('has one order: the running game, players, restart or new game, help', () => {
    const mixed = [
      { ...mk('help', true), place: 'help' as const },
      { ...mk('restart', true), place: 'restart' as const },
      { ...mk('new game'), place: 'restart' as const },
      mk('dice', true),
      { ...mk('invite'), place: 'players' as const },
      mk('undo'),
    ];
    const order = ['dice', 'undo', 'invite', 'restart', 'new game', 'help'];
    const d = splitHeaderItems(mixed, { isDesktop: true, isPhone: false });
    expect(labels(d.toolbar)).toEqual(order);
    const p = splitHeaderItems(mixed, { isDesktop: false, isPhone: true });
    expect(labels(p.toolbar)).toEqual(['dice', 'restart']);
    expect(labels(p.overflow)).toEqual(['undo', 'invite', 'new game', 'help']);
  });
});
