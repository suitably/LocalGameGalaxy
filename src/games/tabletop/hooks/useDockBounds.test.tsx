import { renderToString } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { DOCK_HEIGHT, dockTopOf, useDockBounds, visibleWidth } from './useDockBounds';

const viewport = (value: object | null) => ({
  innerWidth: 800,
  innerHeight: 900,
  visualViewport: value as VisualViewport | null,
});

describe('dock bounds', () => {
  it('falls back to the window size without a visual viewport', () => {
    expect(visibleWidth(viewport(null))).toBe(800);
    expect(dockTopOf(viewport(null))).toBe(900 - DOCK_HEIGHT);
  });

  it('follows the visible part of the page (keyboard, pinch zoom)', () => {
    const win = viewport({ width: 390, height: 400, offsetTop: 20 });
    expect(visibleWidth(win)).toBe(390);
    expect(dockTopOf(win)).toBe(420 - DOCK_HEIGHT);
  });

  it('renders without a window', () => {
    const Probe = () => <i data-w={useDockBounds().width} />;
    expect(renderToString(<Probe />)).toContain('data-w="360"');
  });
});
