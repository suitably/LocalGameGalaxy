import React, { useState } from 'react';
import { Box, Button, Card, CardContent, TextField, Typography } from '@mui/material';
import MenuBookRoundedIcon from '@mui/icons-material/MenuBookRounded';
import { useTranslation } from 'react-i18next';
import { ActiveGamesList } from './ActiveGamesList';
import { PlayerManagerCard, SETUP_CARD_PADDING } from '../../../modules/player-management';
import { PlayModeCard } from './PlayModeCard';
import type { GuessArtGameRecord } from '../logic/types';
import type { LobbyPlayerItem } from '../hooks/useGuessArtLobby';
import { SettingSwitch } from '../../../components/settings';
import { StartGameBar } from '../../../components/games/StartGameBar';

interface GameSetupProps {
  players: LobbyPlayerItem[];
  onAddPlayer: (name: string, isRemote?: boolean) => boolean;
  onToggleRemote?: (name: string) => void;
  onRemovePlayer: (name: string) => void;
  onRenamePlayer: (index: number, name: string) => void;
  onStartGame: (options: { name?: string; language: string; manualWordMode: boolean }) => void;
  activeGames: GuessArtGameRecord[];
  onResumeGame: (gameId: string) => void;
  onDeleteGame: (gameId: string) => void;
  onOpenHistory?: (gameId: string) => void;
  onEditGame?: (game: GuessArtGameRecord) => void;
  onOpenShareLinks?: (game: GuessArtGameRecord) => void;
  onOpenCatalogue?: () => void;
}

export const GameSetup: React.FC<GameSetupProps> = ({
  players,
  onAddPlayer,
  onRemovePlayer,
  onRenamePlayer,
  onToggleRemote,
  onStartGame,
  activeGames,
  onResumeGame,
  onDeleteGame,
  onOpenHistory,
  onEditGame,
  onOpenShareLinks,
  onOpenCatalogue,
}) => {
  const { t, i18n } = useTranslation();
  const [gameName, setGameName] = useState('');
  const [manualWordMode, setManualWordMode] = useState(false);
  const missingPlayers = players.length < 2;

  const handleStart = () => {
    const currentLang = i18n.language.startsWith('de') ? 'de' : 'en';
    onStartGame({
      name: gameName.trim() || undefined,
      language: currentLang,
      manualWordMode,
    });
  };

  return (
    <>
      {/* Top Banner / Info */}
      <Box display="flex" justifyContent="flex-end" alignItems="center" flexWrap="wrap" gap={1}>
        <Box display="flex" alignItems="center" gap={1}>
          {onOpenCatalogue && (
            <Button
              size="small"
              variant="outlined"
              startIcon={<MenuBookRoundedIcon />}
              onClick={onOpenCatalogue}
              sx={{ textTransform: 'none', fontWeight: 600 }}
            >
              {t('guessart.catalogueButton')}
            </Button>
          )}
        </Box>
      </Box>

      {/* Active Games Section */}
      <ActiveGamesList
        games={activeGames}
        onResumeGame={onResumeGame}
        onDeleteGame={onDeleteGame}
        onOpenHistory={onOpenHistory}
        onEditGame={onEditGame}
        onOpenShareLinks={onOpenShareLinks}
      />

      {/* Live (party room) or per-player links over days */}
      <PlayModeCard />

      {/* Players Setup Card */}
      <PlayerManagerCard
        players={players}
        onAddPlayer={onAddPlayer}
        onRemovePlayer={(val) => onRemovePlayer(String(val))}
        onRenamePlayer={onRenamePlayer}
        onToggleRemote={onToggleRemote}
        title={t('guessart.playersTitle')}
        placeholder={t('guessart.playerNamePlaceholder')}
        minPlayers={2}
      />

      {/* Game Options Card */}
      <Card sx={{ boxShadow: 0 }}>
        <CardContent sx={{ p: SETUP_CARD_PADDING }}>
          <Typography variant="h6" gutterBottom>
            {t('guessart.optionsTitle')}
          </Typography>

          <TextField
            size="small"
            fullWidth
            label={t('guessart.gameName')}
            placeholder={t('guessart.gameNamePlaceholder')}
            value={gameName}
            onChange={(e) => setGameName(e.target.value)}
            sx={{ mb: 2 }}
          />

          <SettingSwitch
            strong
            checked={manualWordMode}
            onChange={setManualWordMode}
            label={t('guessart.manualWordMode')}
            description={t('guessart.manualWordModeDesc')}
          />
        </CardContent>
      </Card>

      <StartGameBar
        label={t('guessart.startGame')}
        hint={missingPlayers ? t('lobby.minPlayers', { min: 2 }) : undefined}
        disabled={missingPlayers}
        onClick={handleStart}
      />
    </>
  );
};
