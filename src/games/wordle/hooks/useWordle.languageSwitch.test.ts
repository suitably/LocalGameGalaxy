import { describe, expect, it, vi } from 'vitest';

// Minimal hook runner (no DOM in these tests): synchronous slot store, effects not run.
const rt = vi.hoisted(() => ({ slots: [] as unknown[], i: 0, dirty: false, render: () => {} }));
vi.mock('react', () => ({
  useState: <T>(init: T | (() => T)) => {
    const idx = rt.i++;
    if (!(idx in rt.slots)) rt.slots[idx] = typeof init === 'function' ? (init as () => T)() : init;
    const set = (v: T | ((p: T) => T)) => {
      rt.slots[idx] = typeof v === 'function' ? (v as (p: T) => T)(rt.slots[idx] as T) : v;
      rt.dirty = true;
      rt.render();
    };
    return [rt.slots[idx], set];
  },
  useRef: <T>(init: T) => {
    const idx = rt.i++;
    if (!(idx in rt.slots)) rt.slots[idx] = { current: init };
    return rt.slots[idx];
  },
  useEffect: () => undefined,
  useCallback: <T>(fn: T) => fn,
  useMemo: <T>(fn: () => T) => fn(),
}));

import { useWordle } from './useWordle';
import { wordleEngine } from '../logic/wordleEngine';

function mount(language: string, mode: 'practice' | 'daily') {
  rt.slots = [];
  let lang = language;
  const ref: { current: ReturnType<typeof useWordle> } = { current: undefined as never };
  let rendering = false;
  rt.render = () => {
    if (rendering) return;
    rendering = true;
    do {
      rt.dirty = false;
      rt.i = 0;
      // eslint-disable-next-line react-hooks/rules-of-hooks -- hook stand-in: the test runs the hook outside React
      ref.current = useWordle(lang, mode);
    } while (rt.dirty);
    rendering = false;
  };
  rt.render();
  return {
    ref,
    setLanguage: (l: string) => {
      lang = l;
      rt.render();
    },
  };
}

describe('useWordle (audit3)', () => {
  it('LX-9: switching the language in practice mode brings a target word of that language', () => {
    const h = mount('en', 'practice');
    expect(wordleEngine.getTargetWordList('en')).toContain(h.ref.current.state.targetWord);
    h.setLanguage('de');
    expect(wordleEngine.getTargetWordList('de')).toContain(h.ref.current.state.targetWord);
  });
});
