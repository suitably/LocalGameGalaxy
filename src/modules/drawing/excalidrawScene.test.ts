import { describe, expect, it } from 'vitest';
import {
  draftOfScene,
  getOrderedElements,
  parseSceneData,
  submissionOfScene,
} from './excalidrawScene';

const line = { id: 'line', type: 'freedraw' };
const page = {
  id: 'page',
  type: 'iframe',
  customData: { generationData: { status: 'done', html: '<img src="https://foreign.example">' } },
};

describe('a page inside a drawing (#2142)', () => {
  it('is dropped from a drawing that was received or saved', () => {
    const scene = parseSceneData(JSON.stringify({ elements: [page, line] }));
    expect(getOrderedElements(scene)).toEqual([line]);
  });

  it('is neither sent nor kept as a draft', () => {
    const scene = { elements: [page, line], appState: {}, files: {} };
    for (const saved of [submissionOfScene(scene), draftOfScene(scene)]) {
      expect(JSON.parse(saved ?? '').elements).toEqual([line]);
    }
  });
});
