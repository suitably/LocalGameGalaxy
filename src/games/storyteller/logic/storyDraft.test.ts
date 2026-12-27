// @vitest-environment happy-dom
import { beforeEach, describe, expect, it } from 'vitest';
import {
  forgetStoryDraft,
  loadStoryDraft,
  removeStoryDraft,
  saveStoryDraft,
  storyDraftSlot,
} from './storyDraft';

const story = (more: Partial<Parameters<typeof storyDraftSlot>[0]> = {}) => ({
  id: 'story',
  createdAt: '2026-12-27T10:00:00.000Z',
  turnNumber: 1,
  players: [
    { id: 'anna', name: 'Anna' },
    { id: 'ben', name: 'Ben' },
  ],
  currentPlayerIndex: 0,
  ...more,
});
const annas = storyDraftSlot(story());

beforeEach(() => {
  localStorage.clear();
  sessionStorage.clear();
  forgetStoryDraft('story');
});

describe('drafts of a story (#2199)', () => {
  it('belong to one turn of one player', () => {
    saveStoryDraft(annas, { text: 'Once' });
    expect(loadStoryDraft(annas)).toEqual({ text: 'Once' });
    expect(loadStoryDraft(storyDraftSlot(story({ currentPlayerIndex: 1 })))).toBeNull();
    expect(loadStoryDraft(storyDraftSlot(story({ turnNumber: 3 })))).toBeNull();
    expect(loadStoryDraft(storyDraftSlot(story({ id: 'other' })))).toBeNull();
  });

  it('go with an empty text and with the story', () => {
    saveStoryDraft(annas, { text: 'Once' });
    saveStoryDraft(annas, { text: '' });
    expect(loadStoryDraft(annas)).toBeNull();
    saveStoryDraft(annas, { text: 'Once' });
    forgetStoryDraft('story');
    expect(loadStoryDraft(annas)).toBeNull();
  });

  it('sending a turn does not remove what the next one has already begun', () => {
    const bens = storyDraftSlot(story({ turnNumber: 2, currentPlayerIndex: 1 }));
    saveStoryDraft(bens, { text: 'there was' });
    removeStoryDraft(annas);
    expect(loadStoryDraft(bens)).toEqual({ text: 'there was' });
  });

  it('of a room stay in the tab and in that game of that room', () => {
    const live = story({ id: 'live' });
    const inRoom = storyDraftSlot(live, 'ABCD');
    saveStoryDraft(inRoom, { text: 'Once' });
    expect(localStorage.length).toBe(0);
    expect(loadStoryDraft(storyDraftSlot(live, 'ABCD'))).toEqual({ text: 'Once' });
    expect(loadStoryDraft(storyDraftSlot(live, 'WXYZ'))).toBeNull();
    const next = { ...live, createdAt: '2026-12-27T11:00:00.000Z' };
    expect(loadStoryDraft(storyDraftSlot(next, 'ABCD'))).toBeNull();
  });

  it('ignores what is not a draft', () => {
    localStorage.setItem(annas.key, '{"turnNumber":1,"playerId":"anna","text":5}');
    expect(loadStoryDraft(annas)).toBeNull();
    localStorage.setItem(
      annas.key,
      '{"turnNumber":1,"playerId":"anna","text":"a","secondsLeft":0}',
    );
    expect(loadStoryDraft(annas)).toEqual({ text: 'a' });
  });
});
