import React, { useState } from 'react';
import {
  Alert,
  Box,
  Button,
  Card,
  CardContent,
  Chip,
  Stack,
  TextField,
  Typography,
} from '@mui/material';
import PersonAddAltRoundedIcon from '@mui/icons-material/PersonAddAltRounded';
import { useTranslation } from 'react-i18next';
import { addPlayerToLobby, isPlaceholder } from './playerLogic';
import { SETUP_CARD_PADDING } from '../../lib/setupCard';
import { RenamePlayerDialog } from './RenamePlayerDialog';
import type { PlayerManagerCardProps } from './types';

export const PlayerManagerCard: React.FC<PlayerManagerCardProps> = ({
  players,
  onAddPlayer,
  onRemovePlayer,
  onRenamePlayer,
  onToggleRemote: _onToggleRemote,
  minPlayers = 2,
  maxPlayers,
  title,
  description,
  placeholder,
  cardVariant = 'elevation',
  sx,
  headerRight,
}) => {
  const { t } = useTranslation();
  const [newPlayerName, setNewPlayerName] = useState('');
  const [feedback, setFeedback] = useState<string | null>(null);
  const [renaming, setRenaming] = useState<number | null>(null);

  const displayTitle = title ?? t('lobby.playersTitle');
  const displayDescription = description ?? t('lobby.playersSetupDesc', { min: minPlayers });
  const displayPlaceholder = placeholder ?? t('lobby.playerNamePlaceholder');

  const handleAdd = () => {
    const { success, reason } = addPlayerToLobby(players, newPlayerName, { maxPlayers });
    if (reason === 'empty') return;
    if (reason === 'max_reached') {
      setFeedback(t('lobby.maxPlayers', { max: maxPlayers }));
    } else if (success && onAddPlayer(newPlayerName.trim()) !== false) {
      setNewPlayerName('');
      setFeedback(null);
    } else {
      setFeedback(t('lobby.duplicatePlayer'));
    }
  };

  return (
    <Card variant={cardVariant} sx={{ boxShadow: 0, ...sx }}>
      <CardContent sx={{ p: SETUP_CARD_PADDING }}>
        {/* Card Header */}
        <Box
          display="flex"
          justifyContent="space-between"
          alignItems="center"
          mb={displayDescription ? 0.5 : 2}
        >
          <Typography variant="h6">
            {displayTitle} ({players.length})
          </Typography>
          {headerRight}
        </Box>

        {displayDescription && (
          <Typography variant="body2" color="text.secondary" sx={{ mb: 2 }}>
            {displayDescription}
          </Typography>
        )}

        {feedback && (
          <Alert severity="warning" onClose={() => setFeedback(null)} sx={{ mb: 2 }}>
            {feedback}
          </Alert>
        )}

        {/* Input & Add Button */}
        <Stack direction={{ xs: 'column', sm: 'row' }} spacing={1.5} sx={{ mb: 2 }}>
          <TextField
            size="small"
            fullWidth
            label={t('lobby.playerName')}
            placeholder={displayPlaceholder}
            slotProps={{
              inputLabel: { shrink: true },
              htmlInput: { 'aria-label': t('lobby.playerName') },
            }}
            value={newPlayerName}
            onChange={(e) => setNewPlayerName(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') {
                e.preventDefault();
                handleAdd();
              }
            }}
          />
          <Button
            variant="outlined"
            startIcon={<PersonAddAltRoundedIcon />}
            onClick={handleAdd}
            sx={{ minWidth: 130, fontWeight: 700 }}
          >
            {t('common.add')}
          </Button>
        </Stack>

        {/* Player Chips */}
        <Stack
          direction="row"
          spacing={1}
          flexWrap="wrap"
          useFlexGap
          sx={{ minHeight: 40, alignItems: 'center' }}
        >
          {players.map((player, idx) => (
            <Chip
              // Names are unique except in old Dart Checker games, whose players have an id.
              key={player.id ?? player.name}
              label={player.name}
              title={t('lobby.renamePlayer', { name: player.name })}
              onClick={() => setRenaming(idx)}
              onDelete={() => onRemovePlayer(player.name, idx)}
              color="primary"
              variant={isPlaceholder(player) ? 'outlined' : 'filled'}
              sx={{ fontWeight: 700, fontSize: '0.875rem', py: 2.2, px: 0.5 }}
            />
          ))}
          {players.length === 0 && (
            <Typography variant="body2" color="text.secondary" sx={{ fontStyle: 'italic', py: 1 }}>
              {t('lobby.noPlayersYet')}
            </Typography>
          )}
        </Stack>
        <RenamePlayerDialog
          players={players}
          index={renaming}
          onRename={onRenamePlayer}
          onClose={() => setRenaming(null)}
        />
      </CardContent>
    </Card>
  );
};
