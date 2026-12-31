import { act } from 'react';

/** Test-only: types `value` into a controlled React input. */
export async function typeInto(input: HTMLInputElement | null, value: string): Promise<void> {
  if (!input) throw new Error('No input to type into');
  await act(async () => {
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set?.call(input, value);
    input.dispatchEvent(new Event('input', { bubbles: true }));
  });
}
