import React, { useState } from 'react';
import { defaultPlayerNames } from '../../../lib/defaultPlayerName';
import { alpha, Box, Card, CardActionArea, Typography, useTheme } from '@mui/material';
import { AreaSymbol } from '../../../components/brand/AreaSymbol';
import { useTranslation } from 'react-i18next';
import type { CardGameDefinition } from '../logic/types';
import { getAllCardGames } from '../logic/gamesCatalogue';
import { PlayerManagerCard, useLobbyPlayers } from '../../../modules/player-management';
import { transitionOf } from '../../../lib/motion';
import { STORAGE_KEYS } from '../../../lib/storage';
import { StartGameBar } from '../../../components/games/StartGameBar';

interface CardsLobbyProps {
  /** The game played last, selected again. */
  initialGameId?: string;
  onStartGame: (game: CardGameDefinition, players: string[]) => void;
}

export const CardsLobby: React.FC<CardsLobbyProps> = ({
  initialGameId = 'schwimmen',
  onStartGame,
}) => {
  const { t } = useTranslation();
  const theme = useTheme();

  const games = getAllCardGames();
  const titleOf = (g: CardGameDefinition) => (g.nameKey ? t(g.nameKey, g.name) : g.name);
  // The list shows as many names as the largest tracker takes; each game's limit applies below.
  const listLimit = Math.max(...games.map((g) => g.maxPlayers ?? 10));
  const [selectedGameId, setSelectedGameId] = useState<string>(initialGameId);

  const {
    players: lobbyPlayers,
    addPlayer,
    removePlayer,
    renamePlayer,
  } = useLobbyPlayers({
    shared: true,
    storageKey: STORAGE_KEYS.CARDS_LOBBY_PLAYERS,
    defaultPlayers: defaultPlayerNames(3),
    minPlayers: 2,
    maxPlayers: listLimit,
  });

  const selectedGame = games.find((g) => g.id === selectedGameId) || games[0];
  const minPlayers = selectedGame.minPlayers ?? 2;
  const maxPlayers = selectedGame.maxPlayers ?? 10;
  const tooFew = lobbyPlayers.length < minPlayers;
  const tooMany = lobbyPlayers.length > maxPlayers;

  return (
    <>
      {/* Select Card Game */}
      <Box>
        <Typography variant="h6" sx={{ mb: 1.5 }}>
          {t('games.cards.select_game')}
        </Typography>

        <Box
          sx={{
            display: 'grid',
            gridTemplateColumns: { xs: '1fr', sm: 'repeat(3, 1fr)' },
            gap: 2,
          }}
        >
          {games.map((g) => {
            const isSelected = g.id === selectedGameId;
            return (
              <Card
                key={g.id}
                sx={{
                  bgcolor: (theme) =>
                    isSelected
                      ? alpha(theme.palette.piece.green, 0.12)
                      : theme.palette.background.paper,
                  border: '2px solid',
                  borderColor: isSelected ? 'piece.green' : 'divider',
                  transition: transitionOf(['background-color', 'border-color']),
                }}
              >
                <CardActionArea
                  onClick={() => setSelectedGameId(g.id)}
                  sx={{ p: 2, height: '100%' }}
                >
                  <Box
                    sx={{
                      display: 'flex',
                      alignItems: 'center',
                      gap: 1.5,
                      mb: 1,
                      '& > svg': { flexShrink: 0 },
                    }}
                  >
                    <AreaSymbol
                      area="cards"
                      color={theme.palette.piece.green}
                      cut={theme.palette.background.paper}
                      size={32}
                    />
                    <Box>
                      <Typography variant="subtitle1">{titleOf(g)}</Typography>
                    </Box>
                  </Box>
                  <Typography variant="body2" color="text.secondary" sx={{ fontSize: '0.875rem' }}>
                    {g.descriptionKey ? t(g.descriptionKey, g.description) : g.description}
                  </Typography>
                </CardActionArea>
              </Card>
            );
          })}
        </Box>
      </Box>

      {/* Players Setup */}
      <PlayerManagerCard
        players={lobbyPlayers}
        onAddPlayer={addPlayer}
        onRemovePlayer={removePlayer}
        onRenamePlayer={renamePlayer}
        minPlayers={minPlayers}
        maxPlayers={maxPlayers}
      />

      <StartGameBar
        label={`${t('games.cards.start_session')} (${titleOf(selectedGame)})`}
        disabled={tooFew || tooMany}
        hint={
          tooMany
            ? t('games.cards.too_many_players', { max: maxPlayers })
            : tooFew
              ? t('lobby.minPlayers', { min: minPlayers })
              : undefined
        }
        onClick={() =>
          onStartGame(
            selectedGame,
            lobbyPlayers.map((p) => p.name),
          )
        }
      />
    </>
  );
};
