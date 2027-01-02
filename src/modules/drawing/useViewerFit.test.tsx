// @vitest-environment happy-dom
import { act, useRef } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import type { ExcalidrawScenePayload } from './excalidrawScene';
import { useViewerFit, type ExcalidrawViewerApi } from './useViewerFit';

Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });

/** Excalidraw's part: it scrolls by the size it knows, which follows the container late. */
let container: string;
let known: string;
let fittedTo: string;
const api: ExcalidrawViewerApi = {
  updateScene: () => {},
  scrollToContent: () => {
    fittedTo = known;
  },
};
let resized: () => void;
let root: Root;

const elements = [{ id: 'a', type: 'freedraw' }];
const scene: ExcalidrawScenePayload = { elements, appState: {}, files: {} };

const Viewer = () => {
  const containerRef = useRef<HTMLDivElement>(null);
  useViewerFit({
    api,
    containerRef,
    elementsToRender: elements as never,
    orderedElements: elements as never,
    scene,
    sceneKey: 'a',
    viewportZoomFactor: 0.85,
  });
  return <div ref={containerRef} />;
};

function turnTo(size: string) {
  container = size;
  resized();
  setTimeout(() => (known = container), 100);
}

beforeEach(() => {
  container = known = '360x720';
  fittedTo = '';
  vi.useFakeTimers();
  vi.spyOn(HTMLElement.prototype, 'clientWidth', 'get').mockReturnValue(300);
  vi.spyOn(HTMLElement.prototype, 'clientHeight', 'get').mockReturnValue(300);
  vi.stubGlobal(
    'ResizeObserver',
    class {
      constructor(callback: () => void) {
        resized = callback;
      }
      observe() {}
      disconnect() {}
    },
  );
  root = createRoot(document.createElement('div'));
  act(() => root.render(<Viewer />));
  vi.advanceTimersByTime(1000);
});
afterEach(() => {
  act(() => root.unmount());
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

it('fits a shown drawing to the new size when the phone is turned, both ways (#1427)', () => {
  expect(fittedTo).toBe('360x720');
  turnTo('740x360');
  vi.advanceTimersByTime(1000);
  expect(fittedTo).toBe('740x360');
  turnTo('360x720');
  vi.advanceTimersByTime(1000);
  expect(fittedTo).toBe('360x720');
});

it('fits to the last size of a window that is being dragged, and not after leaving', () => {
  for (const size of ['800x600', '900x700', '1100x750']) {
    turnTo(size);
    vi.advanceTimersByTime(16);
  }
  vi.advanceTimersByTime(1000);
  expect(fittedTo).toBe('1100x750');
  turnTo('500x500');
  act(() => root.unmount());
  vi.advanceTimersByTime(1000);
  expect(fittedTo).toBe('1100x750');
  root = createRoot(document.createElement('div'));
});
