// @vitest-environment happy-dom
import { act, useEffect } from 'react';
import { createRoot } from 'react-dom/client';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { Dialog } from '@mui/material';
import { NotificationProvider } from './NotificationProvider';
import { useNotify, type Notify } from '../../hooks/notifyContextCore';
import { NOTICE_MS } from '../../lib/notifyQueue';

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

it('keeps an untilClosed toast until it is closed, also after another toast', async () => {
  vi.useFakeTimers();
  let notify: Notify = () => {};
  function Shell() {
    const current = useNotify();
    useEffect(() => void (notify = current), [current]);
    return null;
  }
  const container = document.body.appendChild(document.createElement('div'));
  const root = createRoot(container);
  const wait = (ms: number) => act(async () => void (await vi.advanceTimersByTimeAsync(ms)));
  const shown = () => document.querySelector('.MuiAlert-message')?.textContent;
  try {
    await act(async () =>
      root.render(
        <NotificationProvider>
          <Shell />
        </NotificationProvider>,
      ),
    );
    await act(async () => notify('Not saved', 'warning', undefined, { untilClosed: true }));
    await wait(60_000);
    expect(shown()).toBe('Not saved');

    await act(async () => notify('Ann joined'));
    expect(shown()).toBe('Ann joined');
    await wait(NOTICE_MS);
    await wait(1_000); // the exit transition starts once React has rendered the closing toast
    expect(shown()).toBe('Not saved');
    expect(document.querySelector('[role="alert"]')?.textContent).toBe('');

    await act(async () => document.querySelector<HTMLElement>('.MuiAlert-action button')?.click());
    await wait(1_000);
    expect(shown()).toBeUndefined();
  } finally {
    act(() => root.unmount());
    container.remove();
    vi.useRealTimers();
  }
});

it('takes a toast away on its signal; onClosed is only for the user (#2500)', async () => {
  vi.useFakeTimers();
  let notify: Notify = () => {};
  function Shell() {
    const current = useNotify();
    useEffect(() => void (notify = current), [current]);
    return null;
  }
  const container = document.body.appendChild(document.createElement('div'));
  const root = createRoot(container);
  const wait = (ms: number) => act(async () => void (await vi.advanceTimersByTimeAsync(ms)));
  const shown = () => document.querySelector('.MuiAlert-message')?.textContent;
  const onClosed = vi.fn();
  const ask = async (signal: AbortSignal) => {
    await act(async () =>
      notify('Reload?', 'info', undefined, { untilClosed: true, signal, onClosed }),
    );
    expect(shown()).toBe('Reload?');
  };
  try {
    await act(async () =>
      root.render(
        <NotificationProvider>
          <Shell />
        </NotificationProvider>,
      ),
    );
    const left = new AbortController();
    await ask(left.signal);
    await act(async () => left.abort());
    await wait(1_000);
    expect(shown()).toBeUndefined();
    expect(onClosed).not.toHaveBeenCalled();

    await ask(new AbortController().signal);
    await act(async () => document.querySelector<HTMLElement>('.MuiAlert-action button')?.click());
    await wait(1_000);
    expect(shown()).toBeUndefined();
    expect(onClosed).toHaveBeenCalledOnce();
  } finally {
    act(() => root.unmount());
    container.remove();
    vi.useRealTimers();
  }
});
