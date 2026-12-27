/**
 * The text of a turn that is not sent yet [ID: LOGIC-STORY-DRAFT]
 *
 * One draft per story, for the turn and player it was written for: anyone else and any other turn
 * starts empty. A story over days keeps it in local storage; a story in a party room lives only as
 * long as the room, so its draft stays in the tab's session storage.
 */
import { sessionStorageSafe, storage, STORAGE_PREFIXES } from '../../../lib/storage';
import { isRecord } from '../../../lib/utils/isRecord';
import type { StoryGameRecord } from '../types';

export interface StoryDraft {
  text: string;
  /** Time attack: what was left of the turn, so that leaving the screen does not add time. */
  secondsLeft?: number;
}

export interface StoryDraftSlot {
  key: string;
  turnNumber: number;
  playerId: string;
  inRoom: boolean;
}

const localKey = (gameId: string) => `${STORAGE_PREFIXES.STORYTELLER_DRAFT}${gameId}`;
const storeOf = (slot: StoryDraftSlot) => (slot.inRoom ? sessionStorageSafe : storage);

/** Every room story has the same id; the room and its start tell them apart. */
export const storyDraftSlot = (
  game: Pick<StoryGameRecord, 'id' | 'createdAt' | 'turnNumber' | 'players' | 'currentPlayerIndex'>,
  roomId?: string,
): StoryDraftSlot => ({
  key: localKey(roomId ? `${roomId}_${game.createdAt}` : game.id),
  turnNumber: game.turnNumber,
  playerId: game.players[game.currentPlayerIndex]?.id ?? '',
  inRoom: Boolean(roomId),
});

export function loadStoryDraft(slot: StoryDraftSlot): StoryDraft | null {
  const stored = storeOf(slot).getJson<unknown>(slot.key, null);
  if (!isRecord(stored) || typeof stored.text !== 'string') return null;
  if (stored.turnNumber !== slot.turnNumber || stored.playerId !== slot.playerId) return null;
  const { text, secondsLeft } = stored;
  return typeof secondsLeft === 'number' && secondsLeft > 0 ? { text, secondsLeft } : { text };
}

/** Keeps the draft of this turn; without text there is none. */
export function saveStoryDraft(slot: StoryDraftSlot, draft: StoryDraft): void {
  const { key, turnNumber, playerId } = slot;
  if (draft.text) storeOf(slot).setJson(key, { turnNumber, playerId, ...draft });
  else removeStoryDraft(slot);
}

/** The turn was sent: removes its draft, not one that the next turn has already begun. */
export function removeStoryDraft(slot: StoryDraftSlot): void {
  if (loadStoryDraft(slot)) storeOf(slot).remove(slot.key);
}

/** A story was deleted from this device. */
export const forgetStoryDraft = (gameId: string): void => storage.remove(localKey(gameId));
