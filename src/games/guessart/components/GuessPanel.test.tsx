// @vitest-environment happy-dom
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { GuessArtRound } from '../logic/types';
import { GuessPanel } from './GuessPanel';

vi.mock('./ExcalidrawViewer', () => ({ ExcalidrawViewer: () => null }));
vi.mock('react-i18next', () => ({ useTranslation: () => ({ t: (key: string) => key }) }));
Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });

const round = (fields: Partial<GuessArtRound> = {}) =>
  ({ id: 'r1', hintLevel: 0, hintLetters: [], ...fields }) as GuessArtRound;

let host: HTMLElement;
let root: Root;
const submit = vi.fn<(guess: string) => Promise<{ correct: boolean }>>();

const show = (currentRound: GuessArtRound) =>
  act(async () =>
    root.render(
      <GuessPanel
        currentRound={currentRound}
        onSubmitGuess={submit}
        onRequestHint={async () => ({ exhausted: true })}
      />,
    ),
  );

const input = () => host.querySelector('input')!;

async function type(value: string) {
  await act(async () => {
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(input(), value);
    input().dispatchEvent(new Event('input', { bubbles: true }));
  });
}

async function send(value: string) {
  await type(value);
  await act(async () =>
    host.querySelector<HTMLElement>('[aria-label="guessart.submitGuess"]')!.click(),
  );
}

beforeEach(() => {
  submit.mockReset().mockResolvedValue({ correct: false });
  host = document.body.appendChild(document.createElement('div'));
  root = createRoot(host);
});
afterEach(() => {
  act(() => root.unmount());
  host.remove();
});

describe('a repeated guess', () => {
  it('is refused once it was evaluated', async () => {
    await show(round());
    await send('Dog');
    await send('dog');
    expect(submit).toHaveBeenCalledTimes(1);
    expect(host.textContent).toContain('guessart.repeatedGuess');
  });

  it('is sent again after a failed submit', async () => {
    submit.mockRejectedValueOnce(new Error('no storage'));
    await show(round());
    await send('Dog');
    expect(host.textContent).toContain('guessart.turnError.failed');
    expect(host.textContent).not.toContain('no storage');
    await send('Dog');
    expect(submit).toHaveBeenCalledTimes(2);
  });

  it('is allowed in the next round', async () => {
    await show(round());
    await send('Dog');
    await show(round({ id: 'r2' }));
    await send('Dog');
    expect(submit).toHaveBeenCalledTimes(2);
  });
});
