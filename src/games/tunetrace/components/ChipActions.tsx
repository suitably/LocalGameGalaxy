/**
 * What can be done with chips in this part of the turn: call a veto, give a chip, take a song from
 * the discard pile [ID: GAME-TUNETRACE-CHIP-ACTIONS]
 */
import React, { useState } from 'react';
import { Button, Stack, Typography } from '@mui/material';
import { useTranslation } from 'react-i18next';
import { useNotify } from '../../../hooks/notifyContextCore';
import type { ChipPlay } from '../hooks/useChips';
import { discardPile, hasFreeGap } from '../logic/chips';
import type { ChipTable, TimelineTurn, Versus } from '../logic/types';
import { DiscardPileDialog } from './DiscardPileDialog';
import { PlayerChoiceDialog } from './PlayerChoiceDialog';

interface ChipActionsProps {
  turn: Versus<TimelineTurn>;
  chips: ChipTable;
  chipPlay: ChipPlay;
  /** Who is choosing a gap for a veto. */
  vetoerId: string | null;
  onVetoer: (playerId: string | null) => void;
  /** A song from the pile changed the gaps of the timeline. */
  onTaken: () => void;
}

export const ChipActions: React.FC<ChipActionsProps> = ({
  turn,
  chips,
  chipPlay,
  vetoerId,
  onVetoer,
  onTaken,
}) => {
  const { t } = useTranslation();
  const notify = useNotify();
  const [dialog, setDialog] = useState<'give' | 'veto' | 'pile' | null>(null);
  const close = () => setDialog(null);
  const { players, playerId } = turn;
  const nameOf = (wanted: string | null) => players.find(({ id }) => id === wanted)?.name ?? '';
  const vetoer = players.find(({ id }) => id === vetoerId);
  const pile = turn.phase === 'vetoing' ? [] : discardPile(turn);

  return (
    <>
      {turn.phase === 'vetoing' && (
        <Stack direction="row" spacing={1} sx={{ alignItems: 'center' }}>
          <Typography role="status" sx={{ flex: 1, minWidth: 0, overflowWrap: 'anywhere' }}>
            {vetoerId === null
              ? t('games.tunetrace.chips.veto_hint')
              : t('games.tunetrace.chips.veto_place_hint', { name: nameOf(vetoerId) })}
            {vetoer?.decadeIsEnough &&
              ` ${t(`games.tunetrace.timeline.${vetoer.members ? 'decade_turn_team' : 'decade_turn'}`)}`}
          </Typography>
          {/* One button for both, so that the focus comes back to it from the dialog. */}
          <Button
            variant="outlined"
            size="large"
            disabled={vetoerId === null && !hasFreeGap(turn)}
            onClick={() => (vetoerId === null ? setDialog('veto') : onVetoer(null))}
            sx={{ flexShrink: 0 }}
          >
            {vetoerId === null ? t('games.tunetrace.chips.veto') : t('common.cancel')}
          </Button>
        </Stack>
      )}
      {turn.phase !== 'vetoing' && (
        <Stack direction="row" spacing={1} useFlexGap sx={{ flexWrap: 'wrap' }}>
          {turn.phase === 'revealed' && (
            <Button
              variant="outlined"
              onClick={() => setDialog('give')}
              sx={{ flex: 1, minHeight: 44 }}
            >
              {t('games.tunetrace.chips.give')}
            </Button>
          )}
          <Button
            variant="outlined"
            disabled={!pile.length}
            onClick={() => setDialog('pile')}
            sx={{ flex: 1, minHeight: 44 }}
          >
            {t('games.tunetrace.chips.pile_count', { count: pile.length })}
          </Button>
        </Stack>
      )}
      {dialog === 'veto' && (
        <PlayerChoiceDialog
          title={t('games.tunetrace.chips.veto_who')}
          players={players}
          held={chips.held}
          withoutId={playerId}
          needsChip
          onChoose={(id) => {
            onVetoer(id);
            close();
          }}
          onClose={close}
        />
      )}
      {dialog === 'give' && (
        <PlayerChoiceDialog
          title={t('games.tunetrace.chips.give_who')}
          players={players}
          held={chips.held}
          preselectedId={playerId}
          onChoose={(id) => {
            chipPlay.add(id, 1);
            notify(t('games.tunetrace.chips.given', { name: nameOf(id) }), 'success');
            close();
          }}
          onClose={close}
        />
      )}
      {dialog === 'pile' && (
        <DiscardPileDialog
          songs={pile}
          name={nameOf(playerId)}
          chips={chips.held[playerId] ?? 0}
          onChips={(by) => chipPlay.add(playerId, by)}
          onTake={({ youtubeId, title }) => {
            chipPlay.takeSong(youtubeId);
            notify(t('games.tunetrace.chips.taken', { name: nameOf(playerId), title }), 'success');
            onTaken();
            close();
          }}
          onClose={close}
        />
      )}
    </>
  );
};
