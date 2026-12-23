import { describe, expect, it } from 'vitest';
import { createOneShotTracker, withPencil } from './drawingTools';
import { parseSceneData } from './excalidrawScene';

const app = (type: string, more: Record<string, unknown> = {}) => ({
  activeTool: { type },
  cursorButton: 'up',
  ...more,
});

describe('withPencil', () => {
  it('opens a scene with the pencil, whatever tool it was saved with, and keeps the rest', () => {
    const saved = parseSceneData({
      elements: [{ id: 'a', type: 'freedraw' }],
      appState: { activeTool: { type: 'selection' }, viewBackgroundColor: 'pink' },
    });
    const scene = withPencil(saved);
    expect(scene.appState).toMatchObject({
      activeTool: { type: 'freedraw', locked: false },
      viewBackgroundColor: 'pink',
    });
    expect(scene.elements).toEqual(saved.elements);
  });
});

describe('createOneShotTracker', () => {
  it('asks for the pencil once after a shape was drawn', () => {
    const tracker = createOneShotTracker();
    expect(tracker.change(app('line'))).toBe(false);
    tracker.press();
    expect(tracker.change(app('line', { cursorButton: 'down' }))).toBe(false);
    expect(tracker.change(app('selection'))).toBe(true);
    expect(tracker.change(app('selection'))).toBe(false);
  });

  it('waits until a text is typed', () => {
    const tracker = createOneShotTracker();
    tracker.change(app('text'));
    tracker.press();
    expect(tracker.change(app('selection', { editingTextElement: { id: 't' } }))).toBe(false);
    expect(tracker.change(app('selection'))).toBe(true);
  });

  it('comes back after an image, which needs no press on the canvas', () => {
    const tracker = createOneShotTracker();
    tracker.change(app('image'));
    expect(tracker.change(app('selection'))).toBe(true);
  });

  it('leaves the selection arrow alone when the player chose it', () => {
    const tracker = createOneShotTracker();
    tracker.press();
    expect(tracker.change(app('selection'))).toBe(false);
    tracker.change(app('rectangle'));
    expect(tracker.change(app('selection'))).toBe(false);
    tracker.press();
    expect(tracker.change(app('selection'))).toBe(false);
  });

  it('forgets a used tool when another one is chosen', () => {
    const tracker = createOneShotTracker();
    tracker.change(app('line'));
    tracker.press();
    tracker.change(app('rectangle'));
    expect(tracker.change(app('selection'))).toBe(false);
  });

  const kept = (type: string) => app(type, { activeTool: { type, locked: true } });

  it('leaves the arrow alone when the player chose it after a kept shape tool', () => {
    const tracker = createOneShotTracker();
    tracker.change(kept('rectangle'));
    tracker.press();
    expect(tracker.change(kept('rectangle'))).toBe(false);
    expect(tracker.change(kept('selection'))).toBe(false);
  });

  it('comes back when "keep" is switched off, for which Excalidraw drops the tool', () => {
    const tracker = createOneShotTracker();
    tracker.change(kept('rectangle'));
    expect(tracker.change(app('selection'))).toBe(true);
    tracker.change(kept('selection'));
    expect(tracker.change(app('selection'))).toBe(false);
  });
});
