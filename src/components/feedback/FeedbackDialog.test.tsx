// @vitest-environment happy-dom
import { act, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { MemoryRouter, useLocation } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { FeedbackDialog } from './FeedbackDialog';
import { registerFeedbackRelay, type FeedbackResult } from '../../lib/feedbackRelay';
import { storage, STORAGE_KEYS } from '../../lib/storage';

Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });
vi.mock('react-i18next', () => ({
  useTranslation: () => ({ t: (key: string) => key }),
}));

/** A running game: its state is lost when it unmounts. */
function Game() {
  const { pathname } = useLocation();
  const [score, setScore] = useState(0);
  return (
    <button id="game" onClick={() => setScore(score + 1)}>
      {`${pathname}:${score}`}
    </button>
  );
}

const byText = (text: string) =>
  [...document.querySelectorAll<HTMLElement>('button, a')].find((el) => el.textContent === text);
const field = (index: number) =>
  document.querySelectorAll<HTMLInputElement | HTMLTextAreaElement>(
    '[role="dialog"] input, [role="dialog"] textarea:not([aria-hidden])',
  )[index];

async function type(el: HTMLInputElement | HTMLTextAreaElement, value: string) {
  const proto = Object.getPrototypeOf(el) as object;
  await act(async () => {
    Object.getOwnPropertyDescriptor(proto, 'value')?.set?.call(el, value);
    el.dispatchEvent(new Event('input', { bubbles: true }));
  });
}
const closeButton = () =>
  document.querySelector<HTMLElement>('[role="dialog"] [aria-label="common.close"]');
const click = (el: HTMLElement | null | undefined) => act(async () => el?.click());
const close = async () => {
  await click(closeButton());
  // the closing transition
  await act(async () => new Promise((resolve) => setTimeout(resolve, 300)));
  expect(document.querySelector('[role="dialog"]')).toBeNull();
};
const open = () => act(async () => window.dispatchEvent(new Event('feedback:open')));
const writeReport = async () => {
  await type(field(0), 'Dice stuck');
  await type(field(1), 'They never stop');
};

describe('FeedbackDialog', () => {
  let cleanup = () => {};
  const game = () => document.getElementById('game');

  beforeEach(async () => {
    storage.clear();
    // happy-dom follows links; the tests only look at them
    document.addEventListener('click', stopLinks);
    const container = document.body.appendChild(document.createElement('div'));
    const root = createRoot(container);
    cleanup = () => {
      act(() => root.unmount());
      container.remove();
    };
    await act(async () =>
      root.render(
        <MemoryRouter initialEntries={['/games/kniffel?room=SECRET']}>
          <Game />
          <FeedbackDialog />
        </MemoryRouter>,
      ),
    );
    await click(game());
  });
  afterEach(() => {
    cleanup();
    document.removeEventListener('click', stopLinks);
    vi.restoreAllMocks();
  });
  const stopLinks = (e: Event) => {
    if ((e.target as Element).closest('a')) e.preventDefault();
  };

  it('opens over the running game without a token and offers the filled-in form', async () => {
    await open();
    expect(document.querySelector('[role="dialog"]')).not.toBeNull();
    expect(game()?.textContent).toBe('/games/kniffel:1');

    await writeReport();
    const link = byText('feedback.open_github') as HTMLAnchorElement;
    const query = new URL(link.href).searchParams;
    expect(link.target).toBe('_blank');
    expect(query.get('title')).toBe('Dice stuck');
    expect(query.get('what')).toBe('They never stop');
    expect(query.get('screen')).toBe('/games/kniffel');
    expect(link.href).not.toContain('SECRET');
    expect(byText('feedback.send')).toBeUndefined();

    await close();
    expect(game()?.textContent).toBe('/games/kniffel:1');
  });

  // the setup wizard of older versions stored a token on devices that never had a server
  it('does not offer to send with a token but no server', async () => {
    storage.set(STORAGE_KEYS.HELPER_TOKEN, 'leftover');
    await open();
    expect(byText('feedback.send')).toBeUndefined();
  });

  it('offers to send with a paired server', async () => {
    storage.set(STORAGE_KEYS.HELPER_URL, 'http://server:3000');
    storage.set(STORAGE_KEYS.HELPER_TOKEN, 'paired');
    await open();
    expect(byText('feedback.send')).toBeDefined();
  });

  it('keeps the text and offers the form when the host cannot send', async () => {
    const relay = vi.fn(async (): Promise<FeedbackResult> => ({
      success: false,
      code: 'no_token',
      error: 'x',
    }));
    const unregister = registerFeedbackRelay(relay);
    await open();
    await writeReport();
    await click(byText('feedback.send'));
    unregister();

    expect(relay).toHaveBeenCalledOnce();
    expect(document.querySelector('[role="alert"]')?.textContent).toContain('feedback.send_failed');
    expect(field(1).value).toBe('They never stop');
    expect((byText('feedback.open_github') as HTMLAnchorElement).href).toContain('Dice+stuck');
  });

  it('sends with the own token, thanks and starts empty the next time', async () => {
    storage.set(STORAGE_KEYS.GITHUB_TOKEN, 'ghp_x');
    const fetchMock = vi
      .spyOn(globalThis, 'fetch')
      .mockResolvedValue(new Response(JSON.stringify({ html_url: 'https://github.com/i/1' })));
    await open();
    await click(byText('feedback.kind_idea'));
    await writeReport();
    await click(byText('feedback.send'));

    const sent = JSON.parse(String(fetchMock.mock.calls[0][1]?.body)) as {
      body: string;
      labels: string[];
    };
    expect(sent.labels).toEqual(['user-feedback', 'enhancement']);
    expect(sent.body).toContain('They never stop');
    expect(sent.body).toContain('/games/kniffel');
    expect((byText('feedback.view_issue') as HTMLAnchorElement).href).toBe(
      'https://github.com/i/1',
    );

    await close();
    await open();
    expect(field(0).value).toBe('');
  });

  it('keeps an unsent draft when it is closed by accident', async () => {
    await open();
    await writeReport();
    await close();
    await open();
    expect(field(0).value).toBe('Dice stuck');
  });

  it('keeps its keys from the game underneath', async () => {
    const gameKeys = vi.fn();
    window.addEventListener('keydown', gameKeys);
    await open();
    const press = (key: string) =>
      byText('feedback.kind_idea')!.dispatchEvent(
        new KeyboardEvent('keydown', { key, bubbles: true }),
      );
    for (const key of ['Enter', 'Backspace', 'Delete', 'ArrowLeft', '5']) {
      await act(async () => press(key));
    }
    window.removeEventListener('keydown', gameKeys);
    expect(gameKeys).not.toHaveBeenCalled();
  });
});
