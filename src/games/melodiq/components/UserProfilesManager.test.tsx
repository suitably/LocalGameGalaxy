// @vitest-environment happy-dom
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { primaryButtons } from '../../../lib/testing/primaryButtons';
import { UserProfilesManager } from './UserProfilesManager';

Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });
vi.mock('react-i18next', () => ({
  useTranslation: () => ({ t: (key: string) => key.split('.').pop() }),
}));

afterEach(() => {
  document.body.innerHTML = '';
});

const click = (label: string) =>
  act(() => {
    const buttons = [...document.querySelectorAll('button')];
    buttons.find((b) => (b.getAttribute('aria-label') ?? b.textContent) === label)?.click();
  });

const openDelete = () => {
  const onDelete = vi.fn();
  const root = createRoot(document.body.appendChild(document.createElement('div')));
  act(() =>
    root.render(
      <UserProfilesManager
        profiles={[
          { id: 'a', name: 'Anna', hue: 40 },
          { id: 'b', name: 'Ben', hue: 190 },
        ]}
        onAddProfile={vi.fn()}
        onUpdateProfile={vi.fn()}
        onDeleteProfile={onDelete}
      />,
    ),
  );
  click('delete');
  return { onDelete, root };
};

describe('UserProfilesManager delete', () => {
  it('asks before deleting and deletes on confirm', () => {
    const { onDelete, root } = openDelete();
    expect(onDelete).not.toHaveBeenCalled();
    // The row buttons are behind the dialog; the confirm button is the one with text.
    act(() => {
      [...document.querySelectorAll<HTMLButtonElement>('.MuiDialog-root button')].at(-1)?.click();
    });
    expect(onDelete).toHaveBeenCalledWith('a');
    act(() => root.unmount());
  });

  it('keeps the profile on cancel', () => {
    const { onDelete, root } = openDelete();
    click('cancel');
    expect(onDelete).not.toHaveBeenCalled();
    act(() => root.unmount());
  });

  it('has no main button: "New user" is a side action (#2380)', () => {
    const { root } = openDelete();
    click('cancel');
    expect(document.body.textContent).toContain('new_user');
    expect(primaryButtons()).toEqual([]);
    act(() => root.unmount());
  });
});
