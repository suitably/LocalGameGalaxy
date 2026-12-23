// @vitest-environment happy-dom
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { expect, it, vi } from 'vitest';
import { EditSessionDialog } from './EditSessionDialog';

Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });

it('saves only the names edited in the dialog, not the old names of the others (#1302)', async () => {
  const onSave = vi.fn(async () => {});
  const root = createRoot(document.createElement('div'));
  const show = (open: boolean, players: { id: string; name: string }[]) =>
    act(async () =>
      root.render(
        <EditSessionDialog open={open} onClose={() => {}} players={players} onSave={onSave} />,
      ),
    );
  const anna = { id: 'a', name: 'Anna' };
  await show(false, []);
  await show(true, [anna, { id: 'b', name: 'Ben' }]);
  // Ben renames himself on his phone while the dialog is open.
  await show(true, [anna, { id: 'b', name: 'Benno' }]);

  const field = document.querySelectorAll<HTMLInputElement>('input')[1];
  const setValue = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!;
  await act(async () => {
    setValue.call(field, 'Anne');
    field.dispatchEvent(new Event('input', { bubbles: true }));
  });
  const save = [...document.querySelectorAll('button')].at(-1)!;
  await act(async () => save.click());

  expect(onSave).toHaveBeenCalledWith({ name: undefined, players: [{ id: 'a', name: 'Anne' }] });
  await act(async () => root.unmount());
});
