import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useNotify } from '../../../hooks/notifyContextCore';
import { removeStoryDraft, type StoryDraftSlot } from '../logic/storyDraft';
import type { StoryTurnOptions } from '../types';

interface StoryTurnSubmitProps {
  slot: StoryDraftSlot;
  onSubmitTurn: (text: string, options?: StoryTurnOptions) => Promise<unknown>;
  onFinishStory: () => Promise<unknown>;
  /** The turn is stored: the text can go. */
  onSent: () => void;
}

/**
 * Sends a turn or finishes the story [ID: HOOK-STORY-TURN-SUBMIT]. What cannot be stored is said in
 * a toast; text and draft stay, so the writer can try again (#2264).
 */
export function useStoryTurnSubmit({
  slot,
  onSubmitTurn,
  onFinishStory,
  onSent,
}: StoryTurnSubmitProps) {
  const { t } = useTranslation();
  const notify = useNotify();
  const [submitting, setSubmitting] = useState(false);
  /** The time ran out, but the turn could not be passed on: it is sent again as it is. */
  const [timeoutUnsent, setTimeoutUnsent] = useState(false);

  const submit = async (text: string, options?: StoryTurnOptions) => {
    setSubmitting(true);
    try {
      await onSubmitTurn(text, options);
      if (slot.inRoom) return; // the text stays until the host takes the turn: they may be away
      removeStoryDraft(slot); // the next turn may have replaced this view already
      onSent();
    } catch (err) {
      console.error('Failed to send the story turn', err);
      if (options?.timedOut) setTimeoutUnsent(true);
      notify(t('storyteller.turnFailed'), 'error');
    } finally {
      setSubmitting(false);
    }
  };

  const finish = async () => {
    try {
      await onFinishStory();
      if (!slot.inRoom) removeStoryDraft(slot);
    } catch (err) {
      console.error('Failed to finish the story', err);
      notify(t('storyteller.finishFailed'), 'error');
    }
  };

  return { submitting, timeoutUnsent, submit, finish };
}
