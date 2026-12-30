// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  claimPopState,
  installWebBack,
  leaveOwnEntry,
  replaceOwnEntry,
  replacePage,
  MARKER_REMOVE_MS,
  OWN_ENTRY,
  type WebBack,
} from './webBack';

interface Entry {
  state: Record<string, unknown> | null;
  href: string;
}
const BASE = 'http://localhost';

/** Session history with an asynchronous `go`, like a browser's. */
class FakeHistory {
  entries: Entry[] = [];
  at = 0;
  get state() {
    return this.entries[this.at].state;
  }
  get length() {
    return this.entries.length;
  }
  pushState(state: Entry['state'], _: string, url: string) {
    this.entries.splice(this.at + 1, Infinity, { state, href: new URL(url, BASE).href });
    this.at++;
  }
  replaceState(state: Entry['state'], _ = '', url = this.entries[this.at].href) {
    this.entries[this.at] = { state, href: new URL(url, BASE).href };
  }
  go(delta: number) {
    setTimeout(() => {
      if (!this.entries[this.at + delta]) return;
      this.at += delta;
      window.dispatchEvent(new Event('popstate'));
    });
  }
  back = () => this.go(-1);
  forward = () => this.go(1);
}

claimPopState();

let history: FakeHistory;
let webBack: WebBack;
let homeAction: (() => void) | null;
/** What the router got to see. */
let shown: string[];

/** React Router: a new page, and the effect of `useWebBack`. */
const open = (path: string) => {
  history.pushState({ idx: history.at + 1, key: `${path}-${history.length}` }, '', path);
  webBack.sync();
};
const setHomeAction = (action: (() => void) | null) => {
  homeAction = action;
  webBack.sync();
};
const settle = () => vi.advanceTimersByTimeAsync(MARKER_REMOVE_MS + 50);
const back = async () => {
  history.back();
  await settle();
};
const path = () => window.location.pathname;
const onMarker = () => Boolean(history.state?.lggBack);

function openDialog(answerRequired = false) {
  const dialog = document.createElement('div');
  dialog.className = 'MuiModal-root';
  dialog.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && !answerRequired) dialog.remove();
  });
  document.body.append(dialog);
  return dialog;
}

beforeEach(() => {
  vi.useFakeTimers();
  history = new FakeHistory();
  history.entries = [{ state: { idx: 0, key: 'hub' }, href: `${BASE}/` }];
  homeAction = null;
  shown = [];
  vi.stubGlobal('history', history);
  vi.spyOn(window, 'history', 'get').mockReturnValue(history as unknown as History);
  vi.spyOn(window, 'location', 'get').mockImplementation(
    () => new URL(history.entries[history.at].href) as unknown as Location,
  );
  webBack = installWebBack({
    homeActionPresent: () => homeAction !== null,
    runHeaderArrow: () => homeAction?.(),
  });
  window.addEventListener('popstate', router);
});
/** The router renders the page of the entry; its effect syncs. */
const router = () => {
  shown.push(path());
  webBack.sync();
};
afterEach(() => {
  webBack.dispose();
  window.removeEventListener('popstate', router);
  document.body.innerHTML = '';
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

describe('back with an open dialog', () => {
  it('closes the dialog and stays; the next one leaves', async () => {
    open('/game');
    const dialog = openDialog();
    await settle();
    expect(onMarker()).toBe(true);
    await back();
    expect(dialog.isConnected).toBe(false);
    expect([path(), onMarker(), shown]).toEqual(['/game', false, []]);
    await back();
    expect(shown).toEqual(['/']);
  });

  it('keeps a dialog that must be answered', async () => {
    open('/game');
    const dialog = openDialog(true);
    await settle();
    await back();
    await back();
    expect([dialog.isConnected, path(), onMarker()]).toEqual([true, '/game', true]);
  });

  it('leaves no dead entry when the dialog closes by its own button', async () => {
    open('/game');
    const dialog = openDialog();
    await settle();
    dialog.remove();
    await settle();
    await back();
    expect(shown).toEqual(['/']);
  });

  it('does not walk back from a page that a dialog opened', async () => {
    open('/game');
    const dialog = openDialog();
    await settle();
    open('/settings');
    dialog.remove();
    await settle();
    expect(path()).toBe('/settings');
    await back(); // to the marker of the game, which is dropped
    expect([path(), onMarker(), shown]).toEqual(['/game', false, ['/game']]);
    await back();
    expect(path()).toBe('/');
  });

  it('notices a menu that stays mounted', async () => {
    const menu = openDialog();
    menu.setAttribute('aria-hidden', 'true');
    await settle();
    expect(onMarker()).toBe(false);
    menu.removeAttribute('aria-hidden');
    await settle();
    expect(onMarker()).toBe(true);
  });
});

describe('back with an action of the header arrow', () => {
  it('runs the action; on the start screen it leaves with one press', async () => {
    open('/game');
    const action = vi.fn(() => {
      homeAction = null;
    });
    setHomeAction(action);
    await back();
    expect([action.mock.calls.length, path()]).toEqual([1, '/game']);
    await back();
    expect(shown).toEqual(['/']);
  });

  it('keeps working while the action stays', async () => {
    open('/game');
    const action = vi.fn();
    setHomeAction(action);
    await back();
    await back();
    expect([action.mock.calls.length, path(), onMarker()]).toEqual([2, '/game', true]);
  });

  it('an action that opens another page is no loop', async () => {
    open('/party');
    open('/game');
    setHomeAction(() => {
      homeAction = null;
      open('/party');
    });
    await back();
    expect(path()).toBe('/party');
    await back(); // over the game that was left and the same party page before it
    expect([path(), shown]).toEqual(['/', ['/']]);
  });

  it('leaves the settings and sub views with their own entries to the history', async () => {
    open('/settings/app/general');
    setHomeAction(vi.fn());
    expect(onMarker()).toBe(false);
    open('/game');
    expect(onMarker()).toBe(true);
    history.pushState({ [OWN_ENTRY]: true }, '', '/game');
    webBack.sync();
    expect(onMarker()).toBe(false);
  });
});

it('a page leaves its own entry also below the marker of a dialog', async () => {
  open('/game');
  history.pushState({ [OWN_ENTRY]: true }, '', '/game');
  openDialog();
  await settle();
  expect(onMarker()).toBe(true);
  leaveOwnEntry();
  await settle();
  expect(history.entries[1].state?.idx).toBe(1);
  expect(history.at).toBeLessThanOrEqual(2);
  expect(shown).toEqual(['/game']);
});

it('a replacing navigation keeps the notes of an own entry, and only of an own entry', () => {
  open('/game');
  const replace = () => replaceOwnEntry(() => history.replaceState({ key: 'new' }));
  history.replaceState({ note: 1 });
  replace();
  expect(history.state).toEqual({ key: 'new' });
  history.replaceState({ key: 'old', note: 1, [OWN_ENTRY]: true });
  replace();
  expect(history.state).toMatchObject({ key: 'new', note: 1, [OWN_ENTRY]: true });
});

it('a page that replaces another leaves nothing of it below, also from the marker (#2364)', async () => {
  const replaceWith = (path: string) =>
    replacePage(() => {
      history.replaceState({ idx: history.at, key: path }, '', path);
      webBack.sync();
    });
  const paths = () => history.entries.slice(0, history.at + 1).map((e) => new URL(e.href).pathname);
  open('/pots');
  open('/pots/new');
  setHomeAction(() => open('/pots'));
  expect(onMarker()).toBe(true);
  replaceWith('/pots/admin');
  await settle();
  expect(paths()).toEqual(['/', '/pots', '/pots/admin', '/pots/admin']);
  expect(onMarker()).toBe(true);
  expect(shown).toEqual([]);

  homeAction = null; // the next page has no action, so no marker either
  replaceWith('/pots');
  await settle();
  expect(paths()).toEqual(['/', '/pots', '/pots']);
  replaceWith('/other'); // not on a marker: at once
  expect(paths()).toEqual(['/', '/pots', '/other']);
});
