import React, { useEffect, useState } from 'react';
import { Box, Button, Stack, Typography } from '@mui/material';
import MenuBookRoundedIcon from '@mui/icons-material/MenuBookRounded';
import { useTranslation } from 'react-i18next';
import { useNavigate } from 'react-router-dom';
import {
  InvitePlayersButton,
  PartyRoomConnecting,
  PartyRoomNotices,
  SkipAwayPlayers,
  useFollowPartyLobby,
} from '../../../modules/party';
import { usePageTitle } from '../../../context/titleContextCore';
import { useHeaderLayout } from '../../../context/headerLayoutContextCore';
import { useWakeLock } from '../../../hooks/useWakeLock';
import { useStoryRoom } from '../hooks/useStoryRoom';
import { StoryWriterView } from './StoryWriterView';
import { StoryReaderModal } from './StoryReaderModal';
import { StorySpectatorView } from './StorySpectatorView';
import { GameLayout } from '../../../components/Layout/GameLayout';
import { GameHelpDialog } from '../../../components/common/GameHelp';
import { howToPlayItem } from '../../../components/common/howToPlayItem';
import { LoadingState } from '../../../components/common/LoadingState';

/** Storyteller played live in a party room: the room's players write in turn. */
export const StoryRoomGame: React.FC<{ roomId: string; language: string }> = ({
  roomId,
  language,
}) => {
  const { t } = useTranslation();
  const navigate = useNavigate();
  usePageTitle(t('games.storyteller.title'));
  const { setHomeAction, setCustomHeaderActions, setMenuItems } = useHeaderLayout();
  useFollowPartyLobby(roomId);
  useWakeLock(true);
  const live = useStoryRoom(roomId, language);
  const [readerOpen, setReaderOpen] = useState(false);
  const [helpOpen, setHelpOpen] = useState(false);
  const { game, entries } = live.state;
  const done = game?.status === 'completed';

  // Header: back arrow = lobby (the game goes on while this device visits it, #657).
  useEffect(() => {
    setHomeAction(() => navigate(`/party?room=${roomId}`));
    setCustomHeaderActions(<InvitePlayersButton game="storyteller" variant="icon" />);
    return () => {
      setHomeAction(null);
      setCustomHeaderActions(null);
      setMenuItems([]);
    };
  }, [navigate, roomId, setHomeAction, setCustomHeaderActions, setMenuItems]);

  const hasGame = Boolean(game);
  useEffect(() => {
    const reader = {
      label: t('storyteller.readStory'),
      icon: <MenuBookRoundedIcon />,
      action: () => setReaderOpen(true),
      showAlways: true,
    };
    setMenuItems([
      ...(hasGame ? [reader] : []),
      howToPlayItem(t, () => setHelpOpen(true), { showAlways: true }),
    ]);
  }, [hasGame, t, setMenuItems]);

  const writer = game?.players[game.currentPlayerIndex];

  return (
    <Box sx={{ display: 'flex', flexDirection: 'column', height: '100%', width: '100%' }}>
      <Box sx={{ flexGrow: 1, minHeight: 0, display: 'flex', flexDirection: 'column' }}>
        {live.synced && <PartyRoomNotices roomId={roomId} hostId={live.state.hostId} />}
        {live.isHost && writer && !done && (
          <SkipAwayPlayers
            roomId={roomId}
            players={[writer]}
            step={`${game.turnNumber}:${game.currentPlayerIndex}`}
            effect="storyteller"
            onSkip={live.skipPlayer}
          />
        )}
        {!live.synced ? (
          <GameLayout dense maxWidth="sm">
            <PartyRoomConnecting label={t('storyteller.roomConnecting')} roomId={roomId} />
          </GameLayout>
        ) : !game ? (
          <LoadingState
            label={
              live.isHost ? t('lobby.minPlayers', { min: 2 }) : t('storyteller.roomConnecting')
            }
          />
        ) : done ? (
          <Stack alignItems="center" gap={2} py={6}>
            <Typography variant="h6">{t('storyteller.roomDone')}</Typography>
            <Button variant="contained" onClick={() => setReaderOpen(true)}>
              {t('storyteller.roomRead')}
            </Button>
          </Stack>
        ) : !game.players.some((p) => p.id === live.myId) ? (
          <StorySpectatorView game={game} entries={entries} />
        ) : live.isMyTurn ? (
          <StoryWriterView
            key={`${game.turnNumber}:${writer?.id}`}
            roomId={roomId}
            game={game}
            entries={entries}
            onSubmitTurn={(text) => live.submitTurn(text)}
            onFinishStory={live.finishStory}
          />
        ) : (
          <LoadingState
            size={28}
            label={t('storyteller.roomWaiting', {
              name: writer?.name,
            })}
          />
        )}
      </Box>

      <GameHelpDialog
        i18nKey="games.storyteller.room.help"
        open={helpOpen}
        onClose={() => setHelpOpen(false)}
      />
      <StoryReaderModal
        open={readerOpen}
        onClose={() => setReaderOpen(false)}
        game={game}
        entries={entries}
      />
    </Box>
  );
};
