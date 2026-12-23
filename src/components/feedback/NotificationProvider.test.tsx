// @vitest-environment happy-dom
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { Dialog } from '@mui/material';
import { NotificationProvider } from './NotificationProvider';
import { useNotify } from '../../hooks/notifyContextCore';

Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });

function Game({ severity }: { severity: 'info' | 'error' }) {
  const notify = useNotify();
  return (
    <Dialog open>
      <button type="button" onClick={() => notify('Ann joined', severity)}>
        go
      </button>
    </Dialog>
  );
}

describe('toasts while a dialog is open', () => {
  let cleanup = () => {};
  afterEach(() => cleanup());

  it.each([
    ['info', 'status'],
    ['error', 'alert'],
  ] as const)('announces %s outside the hidden tree', async (severity, role) => {
    const container = document.body.appendChild(document.createElement('div'));
    const root = createRoot(container);
    cleanup = () => {
      act(() => root.unmount());
      container.remove();
    };
    await act(async () =>
      root.render(
        <NotificationProvider>
          <Game severity={severity} />
        </NotificationProvider>,
      ),
    );
    expect(container.getAttribute('aria-hidden')).toBe('true');

    await act(async () => document.querySelector<HTMLButtonElement>('button')?.click());

    const region = [...document.querySelectorAll(`[role="${role}"]`)].find(
      (el) => el.textContent === 'Ann joined',
    );
    expect(region).toBeDefined();
    expect(region?.closest('[aria-hidden="true"]')).toBeNull();
  });
});

it('runs the action of a toast once and closes it', async () => {
  const retry = vi.fn();
  function Failing() {
    const notify = useNotify();
    return (
      <button
        type="button"
        onClick={() => notify('Failed', 'error', { label: 'Try again', onClick: retry })}
      >
        go
      </button>
    );
  }
  const container = document.body.appendChild(document.createElement('div'));
  const root = createRoot(container);
  await act(async () =>
    root.render(
      <NotificationProvider>
        <Failing />
      </NotificationProvider>,
    ),
  );
  const button = (label: string) =>
    [...document.querySelectorAll('button')].find((el) => el.textContent === label);
  await act(async () => button('go')?.click());
  await act(async () => button('Try again')?.click());
  expect(retry).toHaveBeenCalledTimes(1);
  await vi.waitFor(() => expect(button('Try again')).toBeUndefined());
  act(() => root.unmount());
  container.remove();
});
