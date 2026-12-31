// @vitest-environment happy-dom
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { initialStoryRoom, storyRoomReducer } from '../logic/storyRoom';
import { saveStoryDraft, storyDraftSlot } from '../logic/storyDraft';
import { StoryWriterView } from './StoryWriterView';

Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });

vi.mock('react-i18next', () => ({ useTranslation: () => ({ t: (key: string) => key }) }));

const game = storyRoomReducer(initialStoryRoom('anna'), {
  type: 'start',
  players: [
    { id: 'anna', name: 'Anna' },
    { id: 'ben', name: 'Ben' },
  ],
  language: 'en',
}).game!;

let host: HTMLElement;
let root: Root;
const open = (onSubmitTurn: () => Promise<void>) => {
  host = document.body.appendChild(document.createElement('div'));
  root = createRoot(host);
  const props = { game, entries: [], onSubmitTurn, onFinishStory: async () => {} };
  act(() => root.render(<StoryWriterView {...props} roomId="ABCD" />));
};
const leave = () => {
  act(() => root.unmount());
  host.remove();
};
const text = () => host.querySelector('textarea')!.value;

beforeEach(() => sessionStorage.clear());
afterEach(leave);

it('a text sent in a room stays until the host has taken the turn (#2199)', async () => {
  saveStoryDraft(storyDraftSlot(game, 'ABCD'), { text: 'Once' });
  const send = vi.fn(async () => {}); // handed over; the host is away, so the turn does not move on
  open(send);
  const button = [...host.querySelectorAll('button')].find((b) =>
    b.textContent?.includes('storyteller.submitTurn'),
  );
  await act(async () => button!.click());
  expect(send).toHaveBeenCalledOnce();
  expect(text()).toBe('Once');
  leave();
  open(send);
  expect(text()).toBe('Once');
});
