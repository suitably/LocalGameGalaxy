// @vitest-environment happy-dom
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { StartGameBar } from './StartGameBar';

Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });

type Seen = Pick<IntersectionObserverEntry, 'isIntersecting'>;

let host: HTMLElement;
let root: Root;
/** The observers that watch now; a disconnected one is taken out. */
let watching: { report: (entries: Seen[]) => void; target?: Element; box?: unknown }[];

const bar = () => host.querySelector<HTMLElement>('[data-testid="start-game-bar"]')!;
const hasShadow = () => {
  const { boxShadow } = getComputedStyle(bar());
  return boxShadow !== '' && boxShadow !== 'none' && !boxShadow.includes('transparent');
};
const contentEnds = (inView: boolean) =>
  act(() => watching.forEach(({ report }) => report([{ isIntersecting: inView }])));

const show = (sticky?: boolean) =>
  act(() =>
    root.render(
      <div id="box" style={{ overflowY: 'auto' }}>
        <p>Players</p>
        <StartGameBar label="Start" onClick={() => {}} sticky={sticky} />
      </div>,
    ),
  );

beforeEach(() => {
  watching = [];
  vi.stubGlobal(
    'ResizeObserver',
    class {
      private changed: () => void;
      constructor(changed: () => void) {
        this.changed = changed;
      }
      observe() {
        this.changed();
      }
      disconnect() {}
    },
  );
  vi.stubGlobal(
    'IntersectionObserver',
    class {
      private own: (typeof watching)[number];
      constructor(report: (entries: Seen[]) => void, options: IntersectionObserverInit) {
        this.own = { report, box: options.root };
      }
      observe(target: Element) {
        this.own.target = target;
        watching.push(this.own);
      }
      disconnect() {
        watching = watching.filter((one) => one !== this.own);
      }
    },
  );
  host = document.body.appendChild(document.createElement('div'));
  root = createRoot(host);
});
afterEach(() => {
  act(() => root.unmount());
  host.remove();
  vi.unstubAllGlobals();
});

describe('shadow of the StartGameBar (#2382)', () => {
  it('is there only while content is behind the bar', () => {
    show();
    expect(hasShadow()).toBe(false);
    contentEnds(false);
    expect(hasShadow()).toBe(true);
    contentEnds(true);
    expect(hasShadow()).toBe(false);
  });

  it('watches the end of the content in the box that scrolls, until the bar is gone', () => {
    show();
    expect(watching).toHaveLength(1);
    expect(watching[0].target).toBe(bar().previousElementSibling);
    expect(watching[0].box).toBe(host.querySelector('#box'));
    act(() => root.render(null));
    expect(watching).toHaveLength(0);
  });

  it('is never there on a bar that does not stick', () => {
    show(false);
    expect(watching).toHaveLength(0);
    expect(hasShadow()).toBe(false);
  });
});
