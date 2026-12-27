// @vitest-environment happy-dom
import { act, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { DrawLimitField } from './DrawLimitField';

vi.mock('react-i18next', () => ({ useTranslation: () => ({ t: (key: string) => key }) }));

const Probe = () => {
  const [value, setValue] = useState(3);
  return (
    <>
      <output>{value}</output>
      <DrawLimitField value={value} onChange={setValue} />
    </>
  );
};

describe('DrawLimitField', () => {
  afterEach(() => vi.unstubAllGlobals());

  it('can be cleared and typed anew, and falls back to 1 when left empty', () => {
    vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
    const host = document.body.appendChild(document.createElement('div'));
    const root = createRoot(host);
    act(() => root.render(<Probe />));
    const input = host.querySelector('input')!;
    const stored = () => Number(host.querySelector('output')!.textContent);
    const type = (text: string) =>
      act(() => {
        Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(
          input,
          text,
        );
        input.dispatchEvent(new Event('input', { bubbles: true }));
      });
    const leave = () =>
      act(() => void input.dispatchEvent(new Event('focusout', { bubbles: true })));

    type('');
    expect(input.value).toBe('');
    type('5');
    expect([input.value, stored()]).toEqual(['5', 5]);
    type('');
    leave();
    expect([input.value, stored()]).toEqual(['1', 1]);
    type('900');
    leave();
    expect([input.value, stored()]).toEqual(['500', 500]);
    act(() => root.unmount());
    host.remove();
  });
});
