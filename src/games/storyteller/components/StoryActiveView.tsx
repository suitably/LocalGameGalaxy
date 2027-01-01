import React, { useState } from 'react';
import { Box } from '@mui/material';
import { StoryWriterView } from './StoryWriterView';
import { WaitingForStoryTurnView } from './WaitingForStoryTurnView';
import { StoryReaderModal } from './StoryReaderModal';
import { EditStoryDialog } from './EditStoryDialog';
import { ShareStoryLinksDialog } from './ShareStoryLinksDialog';
import { ShareAgainNotice } from '../../../modules/sharing';
import { playerAssignment } from '../logic/playerAssignment';
import { LocalStoryEngine } from '../logic/engine';
import { isStorySoFarHidden } from '../logic/modifiers';
import { useStoryHeader } from '../hooks/useStoryHeader';
import type { StoryEntry, StoryGameRecord, StoryTurnOptions } from '../types';
import { GameHelpDialog } from '../../../components/common/GameHelp';
import { LoadingState } from '../../../components/common/LoadingState';

interface StoryActiveViewProps {
  game: StoryGameRecord;
  entries: StoryEntry[];
  gameLoading: boolean;
  readerOpen: boolean;
  setReaderOpen: (open: boolean) => void;
  isCurrentTurnLocal: boolean;
  claimPlayer: React.ComponentProps<typeof WaitingForStoryTurnView>['onClaimPlayer'];
  toggleCurrentTurn: () => void;
  onExit: () => void;
  onSubmitTurn: (text: string, options?: StoryTurnOptions) => Promise<void>;
  onFinishStory: () => Promise<void>;
  /** Shows a saved change to names or players and passes it on. */
  shareSnapshot: (game: StoryGameRecord, entries: StoryEntry[]) => void;
}

/** Running-story screen: global-header wiring, writer/waiting view and the story dialogs. */
export const StoryActiveView: React.FC<StoryActiveViewProps> = ({
  game,
  entries,
  gameLoading,
  readerOpen,
  setReaderOpen,
  isCurrentTurnLocal,
  claimPlayer,
  toggleCurrentTurn,
  onExit,
  onSubmitTurn,
  onFinishStory,
  shareSnapshot,
}) => {
  const hidden = isStorySoFarHidden(game);
  const isPlayerLocal = (playerId: string) => playerAssignment.isLocal(game, playerId);
  const [editOpen, setEditOpen] = useState(false);
  const [helpOpen, setHelpOpen] = useState(false);
  const [shareDialogOpen, setShareDialogOpen] = useState(false);
  useStoryHeader({
    game,
    isCurrentTurnLocal,
    onExit,
    onOpenReader: () => setReaderOpen(true),
    onOpenEdit: () => setEditOpen(true),
    onOpenHelp: () => setHelpOpen(true),
    onOpenShare: () => setShareDialogOpen(true),
    onToggleLocalRemote: toggleCurrentTurn,
  });

  return (
    <Box
      sx={{
        display: 'flex',
        flexDirection: 'column',
        height: '100%',
        width: '100%',
        overflow: 'hidden',
      }}
    >
      <Box sx={{ flexGrow: 1, minHeight: 0, display: 'flex', flexDirection: 'column' }}>
        {game.status !== 'completed' && (
          <ShareAgainNotice
            game={game}
            isPlayerLocal={isPlayerLocal}
            isHost={!game.players[0] || isPlayerLocal(game.players[0].id)}
            onOpenShare={() => setShareDialogOpen(true)}
          />
        )}
        {gameLoading && !game ? (
          <LoadingState fullHeight />
        ) : !isCurrentTurnLocal ? (
          <WaitingForStoryTurnView
            game={game}
            onClaimPlayer={claimPlayer}
            onShareTurn={() => setShareDialogOpen(true)}
            onOpenShare={() => setShareDialogOpen(true)}
            onOpenReader={hidden ? undefined : () => setReaderOpen(true)}
          />
        ) : (
          <StoryWriterView
            key={game.turnNumber} // every turn starts with the full time and an empty text field
            game={game}
            entries={entries}
            onSubmitTurn={onSubmitTurn}
            onFinishStory={onFinishStory}
            loading={gameLoading}
          />
        )}
      </Box>

      <StoryReaderModal
        open={readerOpen && !hidden}
        onClose={() => setReaderOpen(false)}
        game={game}
        entries={entries}
      />

      <GameHelpDialog
        i18nKey="games.storyteller.help"
        open={helpOpen}
        onClose={() => setHelpOpen(false)}
      />

      <EditStoryDialog
        open={editOpen}
        onClose={() => setEditOpen(false)}
        game={game}
        onSave={async (payload) => {
          const updated = await LocalStoryEngine.updateGameDetails(game.id, payload);
          shareSnapshot(updated.game, updated.entries);
        }}
      />

      <ShareStoryLinksDialog
        open={shareDialogOpen}
        onClose={() => setShareDialogOpen(false)}
        game={game}
        entries={entries}
        onPlayerChanged={async () => {
          const snap = await LocalStoryEngine.getGameSnapshot(game.id);
          shareSnapshot(snap.game, snap.entries);
        }}
      />
    </Box>
  );
};
