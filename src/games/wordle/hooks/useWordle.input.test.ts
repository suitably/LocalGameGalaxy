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

describe('useWordle (audit 4)', () => {
  it('LW-5: a language switch while in daily mode does not bring back the old-language practice word', () => {
    const h = mount('en', 'practice');
    // A typed letter marks the English game; its word alone does not, both lists share words.
    h.ref.current.addLetter('A');
    h.ref.current.switchMode('daily'); // caches the English practice game
    h.setLanguage('de');
    h.ref.current.switchMode('practice');
    expect(h.ref.current.state.currentInput).toBe('');
    expect(wordleEngine.getTargetWordList('de')).toContain(h.ref.current.state.targetWord);
  });

  it('LW-6: an umlaut key with one slot left does not enter half of its spelling', () => {
    const h = mount('de', 'practice');
    for (const l of 'ABCD') h.ref.current.addLetter(l);
    h.ref.current.addLetter('Ä'); // "AE" does not fit: must not become a plain "A"
    expect(h.ref.current.state.currentInput).toBe('ABCD');
  });
});

describe('useWordle (batched calls)', () => {
  it('5 letters + submitGuess in one tick submits the guess', () => {
    const h = mount('de', 'practice');
    const { addLetter, submitGuess } = h.ref.current;
    for (const l of h.ref.current.state.targetWord) addLetter(l);
    submitGuess();
    expect(h.ref.current.state.guesses).toHaveLength(1);
    expect(h.ref.current.state.status).toBe('won');
  });
});
