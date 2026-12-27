// @vitest-environment happy-dom
import 'fake-indexeddb/auto';
import { act, type ComponentProps } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { DraftedDrawingCanvas } from './DraftedDrawingCanvas';
import { loadDrawingDraft, removeDrawingDraftsOfGame, saveDrawingDraft } from './drawingDrafts';

Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });

interface ExcalidrawProps {
  initialData: { elements: unknown[]; appState: Record<string, unknown> };
  onChange: (elements: unknown[], appState: Record<string, unknown>, files: unknown) => void;
}
let excalidraw: ExcalidrawProps | null;

vi.mock('react-i18next', () => ({ useTranslation: () => ({ t: (key: string) => key }) }));
vi.mock('./ExcalidrawLazy', () => ({
  ExcalidrawLazy: (props: ExcalidrawProps) => {
    excalidraw = props;
    return <canvas />;
  },
}));

type Props = ComponentProps<typeof DraftedDrawingCanvas>;
const anna = { gameId: 'game', turn: '1:cat', playerId: 'anna' };
const line = { id: 'line', type: 'freedraw', points: [[0, 0]], version: 1 };

/** Excalidraw is a stand-in here; that the real one shows a draft is not covered. */
describe('DraftedDrawingCanvas (#2199)', () => {
  let host: HTMLElement;
  let root: Root | null = null;
  const pause = (ms: number) => act(() => new Promise((resolve) => setTimeout(resolve, ms)));
  const leave = () => {
    act(() => root?.unmount());
    root = null;
  };
  async function open(
    draft: Props['draft'] = anna,
    onSubmit: Props['onSubmit'] = async () => {},
    keepSentDraft = false,
  ) {
    leave();
    excalidraw = null;
    root = createRoot(host);
    const props = { draft, onSubmit, keepSentDraft };
    act(() => root!.render(<DraftedDrawingCanvas {...props} />));
    // React shows a change at the end of each `act`.
    for (let i = 0; i < 50 && !excalidraw; i++) await pause(5);
    expect(excalidraw).not.toBeNull();
  }
  const shown = () => excalidraw!.initialData.elements;
  const draw = (elements: unknown[] = [line], appState = {}) =>
    act(() => excalidraw!.onChange(elements, appState, {}));
  const send = () =>
    act(async () => [...host.querySelectorAll<HTMLElement>('button')].at(-1)!.click());

  beforeEach(async () => {
    await removeDrawingDraftsOfGame('game');
    host = document.body.appendChild(document.createElement('div'));
  });
  afterEach(() => {
    leave();
    host.remove();
  });

  it('shows the drawing again after leaving at once', async () => {
    await open();
    expect(shown()).toEqual([]);
    draw();
    await open();
    expect(shown()).toEqual([line]);
  });

  it('keeps it after a pause and when the page is hidden, for a reload', async () => {
    await open();
    draw();
    await pause(600);
    expect(await loadDrawingDraft(anna)).toContain('"line"');
    draw([line, { ...line, id: 'second' }]);
    window.dispatchEvent(new Event('pagehide'));
    expect(await loadDrawingDraft(anna)).toContain('"second"');
  });

  it('keeps nothing of the old screen but the pen and the view', async () => {
    await open();
    draw([line], { width: 360, openDialog: 'help', scrollX: 7, collaborators: new Map() });
    await open();
    expect(excalidraw!.initialData.appState).toMatchObject({ scrollX: 7 });
    for (const key of ['width', 'openDialog', 'collaborators']) {
      expect(excalidraw!.initialData.appState).not.toHaveProperty(key);
    }
  });

  it('gives it to no other player and no other turn', async () => {
    await open();
    draw();
    await open({ ...anna, playerId: 'ben' });
    expect(shown()).toEqual([]);
    await open({ ...anna, turn: '3:dog' });
    expect(shown()).toEqual([]);
  });

  it('forgets a cleared drawing', async () => {
    await open();
    draw();
    await open();
    draw([]);
    await open();
    expect(shown()).toEqual([]);
  });

  it('forgets a drawing that was sent, also when the canvas went away while sending', async () => {
    await open();
    draw();
    await send();
    leave();
    await vi.waitFor(async () => expect(await loadDrawingDraft(anna)).toBeNull());

    await open(anna, async () => leave());
    draw();
    await send();
    await vi.waitFor(async () => expect(await loadDrawingDraft(anna)).toBeNull());
  });

  it('keeps a drawing sent in a room: leaving before the host took it does not lose it', async () => {
    await open(anna, undefined, true);
    draw();
    await send();
    await open(anna, undefined, true);
    expect(shown()).toEqual([line]);
  });

  it('keeps a changed background', async () => {
    await open();
    draw([line], { viewBackgroundColor: '#ffffff' });
    await pause(600);
    draw([line], { viewBackgroundColor: '#ffc9c9' });
    await open();
    expect(excalidraw!.initialData.appState.viewBackgroundColor).toBe('#ffc9c9');
  });

  it('an empty canvas does not remove a draft it never showed', async () => {
    await open(); // as after a read that took too long
    await saveDrawingDraft(anna, '{"elements":[{"id":"line"}]}');
    draw([], { viewBackgroundColor: '#ffffff' });
    leave();
    expect(await loadDrawingDraft(anna)).toContain('"line"');
  });

  it('keeps a drawing whose sending failed, and one the room has not taken yet', async () => {
    await open(anna, () => Promise.reject(new Error('offline')));
    draw();
    await send();
    leave();
    expect(await loadDrawingDraft(anna)).toContain('"line"');

    await open();
    draw([line, { ...line, id: 'second' }]);
    await send(); // the canvas still shows: the turn has not moved on
    expect(await loadDrawingDraft(anna)).toContain('"second"');
  });
});
