// @vitest-environment happy-dom
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { describe, expect, it, vi } from 'vitest';
import { wordleEngine } from '../logic/wordleEngine';
import { WordleBoard } from './WordleBoard';

vi.mock('react-i18next', () => ({
  useTranslation: () => ({
    t: (key: string, o?: { number: number }) => (o ? `${key} ${o.number}` : key),
  }),
}));

describe('Word Guess board for screen readers', () => {
  it('names the rows and says the result of the newest guess', () => {
    vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
    const host = document.createElement('div');
    const root = createRoot(host);
    const show = (guesses: string[]) =>
      act(() =>
        root.render(
          <WordleBoard
            guesses={guesses}
            evaluations={guesses.map((g) => wordleEngine.evaluateGuess(g, 'CHAIR'))}
            currentInput=""
          />,
        ),
      );
    const said = () => host.querySelector('[role="status"]')!.textContent;

    show([]);
    expect(said()).toBe('');
    show(['CRANE']);
    expect(said()).toContain('wordle.row_label 1: C wordle.letter_state.correct, R ');
    expect(host.querySelectorAll('[role="group"]')).toHaveLength(6);
    act(() => root.unmount());
  });
});
