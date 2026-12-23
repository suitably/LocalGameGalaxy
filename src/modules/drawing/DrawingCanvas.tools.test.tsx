// @vitest-environment happy-dom
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { DrawingCanvas } from './DrawingCanvas';

Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });

interface ExcalidrawProps {
  initialData: { appState: { activeTool?: { type: string } } };
  excalidrawAPI: (api: unknown) => void;
  onChange: (elements: unknown[], appState: Record<string, unknown>, files: unknown) => void;
  onMobileChange?: (isMobile: boolean) => void;
}
let excalidraw: ExcalidrawProps;

vi.mock('react-i18next', () => ({
  useTranslation: () => ({ t: (key: string) => key }),
}));
vi.mock('./ExcalidrawLazy', () => ({
  ExcalidrawLazy: (props: ExcalidrawProps) => {
    excalidraw = props;
    return <canvas />;
  },
}));

/** Excalidraw itself is a stand-in here: what its real toolbar does is not covered. */
describe('DrawingCanvas: tools (#1282)', () => {
  const api = { updateScene: vi.fn(), setActiveTool: vi.fn(), toggleSidebar: vi.fn() };
  let host: HTMLElement;
  let root: Root;
  const appState = (type: string) => ({ activeTool: { type }, cursorButton: 'up' });
  const change = (type: string) => act(() => excalidraw.onChange([], appState(type), {}));
  const button = (label: string) => host.querySelector<HTMLElement>(`[aria-label="${label}"]`);

  beforeEach(() => {
    vi.clearAllMocks();
    host = document.body.appendChild(document.createElement('div'));
    root = createRoot(host);
    act(() => root.render(<DrawingCanvas onSubmit={async () => {}} />));
    act(() => excalidraw.excalidrawAPI(api));
  });
  afterEach(() => {
    act(() => root.unmount());
    host.remove();
  });

  it('opens with the pencil, also after the scene is set through the API', () => {
    expect(excalidraw.initialData.appState.activeTool?.type).toBe('freedraw');
    expect(api.updateScene).toHaveBeenCalledWith(
      expect.objectContaining({
        appState: expect.objectContaining({
          activeTool: expect.objectContaining({ type: 'freedraw' }),
        }),
      }),
    );
  });

  it('returns to the pencil after a one-shot tool', () => {
    change('line');
    act(() => {
      host
        .querySelector('canvas')
        ?.dispatchEvent(new window.PointerEvent('pointerdown', { bubbles: true }));
    });
    change('selection');
    expect(api.setActiveTool).toHaveBeenCalledExactlyOnceWith({ type: 'freedraw' });
  });

  it('shows its own tools and a few colors only in the phone layout', () => {
    expect(button('drawing.toolbar')).toBeNull();
    act(() => excalidraw.onMobileChange?.(true));
    expect(button('drawing.tools.freedraw')?.getAttribute('aria-pressed')).toBe('true');
    expect(button('drawing.tools.eraser')).not.toBeNull();
    expect(button('drawing.undo')).not.toBeNull();

    act(() => button('drawing.colors.red')?.click());
    expect(api.updateScene).toHaveBeenLastCalledWith({
      appState: { currentItemStrokeColor: '#e03131' },
    });
    expect(api.setActiveTool).not.toHaveBeenCalled();
  });

  it('draws again when a color is picked with the eraser in hand', () => {
    act(() => excalidraw.onMobileChange?.(true));
    change('eraser');
    act(() => button('drawing.colors.blue')?.click());
    expect(api.setActiveTool).toHaveBeenCalledWith({ type: 'freedraw' });
  });
});
