// @vitest-environment happy-dom
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { expect, it, vi } from 'vitest';
import { validateAndSanitizeGame } from '../../logic/gameValidator';
import { EditGameDialog } from './EditGameDialog';

Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });
vi.mock('react-i18next', () => ({ useTranslation: () => ({ t: (key: string) => key }) }));

it('leaves closing to the owner, so edits that were not stored stay (#2264)', async () => {
  const game = validateAndSanitizeGame({ id: 'mine', name: 'Mine' });
  const onClose = vi.fn();
  const onSave = vi.fn(async () => {}); // the failure is told through `error`
  const root = createRoot(document.createElement('div'));
  const show = (error: string | null) =>
    act(async () => root.render(<EditGameDialog open {...{ game, error, onClose, onSave }} />));
  await show(null);
  const name = () => document.querySelector<HTMLInputElement>('[role=dialog] input')!;
  await act(async () => {
    const { set } = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!;
    set!.call(name(), 'Edited');
    name().dispatchEvent(new Event('input', { bubbles: true }));
  });
  const save = [...document.querySelectorAll('button')].find(
    (b) => b.textContent === 'common.save',
  );
  await act(async () => save!.click());
  await show('Storage is full');
  expect(onSave).toHaveBeenCalledOnce();
  expect(onClose).not.toHaveBeenCalled();
  expect(name().value).toBe('Edited');
  expect(document.querySelector('[role=alert]')?.textContent).toBe('Storage is full');
  act(() => root.unmount());
});
