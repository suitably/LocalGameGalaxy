// @vitest-environment happy-dom
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { CompanionRequestError } from '../../../lib/companion/companionRequest';
import { NotifyContext } from '../../../hooks/notifyContextCore';
import { CreateKeyDialog } from './CreateKeyDialog';
import { DeleteKeyDialog } from './DeleteKeyDialog';
import type { ApiKey } from '../hooks/useServerApiKeys';

vi.mock('react-i18next', () => ({
  useTranslation: () => ({ t: (key: string) => key }),
  initReactI18next: { type: '3rdParty', init: () => {} },
}));

Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });

const key = { id: 'k1', name: 'Phone', token: 't', createdAt: '' } as ApiKey;
const refused = new CompanionRequestError(403, 'Nope');

const button = (text: string) =>
  [...document.querySelectorAll('button')].find((b) => b.textContent === text)!;

describe('API key dialogs', () => {
  let root: Root;
  beforeEach(() => {
    root = createRoot(document.body.appendChild(document.createElement('div')));
  });
  afterEach(() => {
    act(() => root.unmount());
    document.body.innerHTML = '';
  });

  it('says why a key was not created and stays open', async () => {
    const onClose = vi.fn();
    const onCreate = vi.fn().mockRejectedValue(refused);
    await act(async () =>
      root.render(<CreateKeyDialog open onClose={onClose} onCreate={onCreate} />),
    );
    const input = document.querySelector('input')!;
    await act(async () => {
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(input, 'x');
      input.dispatchEvent(new Event('input', { bubbles: true }));
    });
    await act(async () => button('server.admin.create').click());
    expect(document.body.textContent).toContain('server.error.denied (Nope)');
    expect(onClose).not.toHaveBeenCalled();
  });

  it('deletes only after a confirmation and reports a refusal', async () => {
    const notify = vi.fn();
    const onDelete = vi.fn().mockRejectedValue(refused);
    await act(async () =>
      root.render(
        <NotifyContext.Provider value={notify}>
          <DeleteKeyDialog keyData={key} onClose={() => {}} onDelete={onDelete} />
        </NotifyContext.Provider>,
      ),
    );
    expect(onDelete).not.toHaveBeenCalled();
    await act(async () => button('common.delete').click());
    expect(onDelete).toHaveBeenCalledWith('k1');
    expect(notify).toHaveBeenCalledWith('server.error.denied (Nope)', 'error');
  });
});
